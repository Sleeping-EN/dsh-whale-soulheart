    /* Soulheart 5.1.0 home — 12 capability cards, category filter, real read-only summaries. Owned by W4. */

    const SH51_HOME_STYLE = `
.sh51-home{container-type:inline-size;container-name:sh51-home;margin-top:10px}
.sh51-home-sectionhead{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;margin:0 0 10px}
.sh51-home-sectionhead-main{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;min-width:0;flex:1 1 240px}
.sh51-home-title{margin:0;font-size:20px;line-height:1.2;font-weight:700;letter-spacing:-.02em;color:var(--sh51-text)}
.sh51-home-count{margin:0;font-size:12px;line-height:1.4;font-weight:500;color:var(--sh51-muted)}
.sh51-home-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;max-width:100%}
.sh51-home-filters{display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:999px;border:1px solid color-mix(in srgb,var(--sh51-border) 70%,transparent);background:color-mix(in srgb,var(--sh51-surface-2) 72%,transparent);max-width:100%;overflow-x:auto;scrollbar-width:none}
.sh51-home-filters::-webkit-scrollbar{display:none}
.sh51-home-filter{appearance:none;border:1px solid transparent;background:transparent;color:var(--sh51-muted);font-size:12.5px;line-height:1.3;font-weight:600;padding:4px 11px;border-radius:999px;white-space:nowrap;cursor:pointer;transition:background .16s ease,color .16s ease,box-shadow .16s ease}
.sh51-home-filter:hover{color:var(--sh51-text)}
.sh51-home-filter:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-home-filter[aria-pressed="true"]{background:var(--sh51-surface);border-color:var(--sh51-border);color:var(--sh51-text);box-shadow:0 2px 8px rgba(30,48,90,.10)}
.sh51-home-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-items:stretch}
.sh51-cap{position:relative;display:flex;flex-direction:column;min-width:0;border:1px solid var(--sh51-border);border-radius:18px;background:var(--sh51-surface);padding:14px 15px 11px;box-shadow:0 1px 2px rgba(35,55,100,.03);transition:border-color .16s ease,box-shadow .16s ease}
.sh51-cap::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(120% 90% at 100% 0%,color-mix(in srgb,var(--sh51-cap-color,var(--sh51-brand)) 8%,transparent),transparent 58%)}
.sh51-cap:hover{border-color:color-mix(in srgb,var(--sh51-cap-color,var(--sh51-brand)) 36%,var(--sh51-border));box-shadow:var(--sh51-shadow)}
.sh51-cap:focus-within{border-color:color-mix(in srgb,var(--sh51-cap-color,var(--sh51-brand)) 46%,var(--sh51-border))}
.sh51-cap-main{appearance:none;border:0;background:transparent;color:var(--sh51-text);font:inherit;text-align:left;width:100%;min-width:0;margin:0 0 10px;padding:0 2px;border-radius:12px;display:flex;flex-direction:column;gap:8px;cursor:pointer}
.sh51-cap-main:disabled{cursor:default}
.sh51-cap-main:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:4px}
.sh51-cap-head{display:flex;align-items:flex-start;gap:12px;min-width:0}
.sh51-cap-icon{flex:none;width:36px;height:36px;border-radius:11px;display:flex;align-items:center;justify-content:center;color:color-mix(in srgb,var(--sh51-cap-color,var(--sh51-brand)) 76%,var(--sh51-text));background:color-mix(in srgb,var(--sh51-cap-color,var(--sh51-brand)) 13%,var(--sh51-surface));border:1px solid color-mix(in srgb,var(--sh51-cap-color,var(--sh51-brand)) 20%,var(--sh51-border))}
.sh51-cap-titles{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.sh51-cap-title-row{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}
.sh51-cap-title{font-size:14.5px;line-height:1.25;font-weight:700;color:var(--sh51-text);overflow-wrap:anywhere}
.sh51-cap-module{flex:none;font-size:10px;line-height:1.4;font-weight:700;letter-spacing:.02em;color:var(--sh51-muted);border:1px solid var(--sh51-border);border-radius:6px;padding:1px 5px;background:color-mix(in srgb,var(--sh51-surface-2) 70%,transparent)}
.sh51-cap-chevron{flex:none;display:inline-flex;align-items:center;justify-content:center;color:var(--sh51-muted);margin-top:1px;transition:color .16s ease,transform .16s ease}
.sh51-cap:hover .sh51-cap-chevron,.sh51-cap-main:focus-visible .sh51-cap-chevron{color:var(--sh51-cap-color,var(--sh51-brand));transform:translateX(2px)}
.sh51-cap-dynamic{display:flex;flex-direction:column;gap:0;min-width:0}
.sh51-cap-value{display:block;min-width:0;font-size:13px;line-height:1.4;font-weight:600;color:var(--sh51-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sh51-cap-more{margin:0 2px 2px;min-width:0;font-size:11.5px;line-height:1.4;color:var(--sh51-muted)}
.sh51-cap-more-toggle{display:inline-flex;align-items:center;gap:5px;padding:0 2px;border-radius:6px;cursor:pointer;list-style:none}
.sh51-cap-more-toggle::-webkit-details-marker{display:none}
.sh51-cap-more-toggle::before{content:"+";font-size:11px;line-height:1;font-weight:700}
.sh51-cap-more[open] .sh51-cap-more-toggle::before{content:"-"}
.sh51-cap-more-toggle:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-cap-more-copy{margin:4px 0 0;overflow-wrap:anywhere}
.sh51-cap.is-loading .sh51-cap-value{color:var(--sh51-muted);font-weight:500}
.sh51-cap.is-error .sh51-cap-value{color:var(--sh51-error)}
.sh51-cap.is-unknown .sh51-cap-value{color:var(--sh51-muted)}
.sh51-cap-foot{margin-top:auto;padding-top:8px;border-top:1px solid var(--sh51-border);display:flex;flex-direction:column;gap:6px;min-width:0}
.sh51-cap-foot--settings{flex-direction:row;align-items:center;justify-content:space-between;gap:6px 8px;flex-wrap:wrap}
.sh51-cap-foot-note{font-size:11.5px;line-height:1.4;color:var(--sh51-muted);min-width:0}
.sh51-cap-settings{appearance:none;flex:none;border:1px solid var(--sh51-border);border-radius:8px;background:var(--sh51-surface);color:var(--sh51-text);font:inherit;font-size:11.5px;line-height:1.3;font-weight:600;padding:4px 9px;display:inline-flex;align-items:center;gap:6px;cursor:pointer;white-space:nowrap;transition:background .16s ease,border-color .16s ease,color .16s ease}
.sh51-cap-settings:hover{background:var(--sh51-surface-2);border-color:var(--sh51-border-strong)}
.sh51-cap-settings:focus-visible{outline:2px solid var(--sh51-brand);outline-offset:2px}
.sh51-cap-settings:disabled{opacity:.5;cursor:not-allowed}
.sh51-home-empty{margin:0 0 12px}
.sh51-home-empty-actions{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:10px}
.sh51-home-empty-meta{margin:6px 0 0;font-size:11px;line-height:1.45;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-home-alert{margin:0 0 12px}
.sh51-home-alert-title{display:block;font-size:12.5px;font-weight:700;line-height:1.4;color:var(--sh51-error)}
.sh51-home-alert-copy{display:block;margin:2px 0 0;font-size:12px;line-height:1.5;color:var(--sh51-muted);overflow-wrap:anywhere}
.sh51-home-alert-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px}
.sh51-home-quick{margin-top:14px;border:1px solid var(--sh51-border);border-radius:16px;background:color-mix(in srgb,var(--sh51-surface) 78%,transparent);padding:9px 12px;display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap}
.sh51-home-quick-title{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:700;line-height:1.4;color:var(--sh51-muted);white-space:nowrap}
.sh51-home-quick-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;margin-left:auto}
.sh51-home-quick-actions .sh51-btn{font-size:12px}
@media (max-width:1060px){.sh51-home-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){.sh51-home-grid{grid-template-columns:minmax(0,1fr);gap:10px}.sh51-home-sectionhead{align-items:flex-start;margin-bottom:8px}.sh51-home-tools{width:100%}.sh51-home-filters{width:100%;justify-content:flex-start;padding:4px}.sh51-home-filter{padding:6px 12px}.sh51-cap{padding:12px 13px 10px;border-radius:16px}.sh51-home-quick-actions{margin-left:0;width:100%}.sh51-home-quick-actions .sh51-btn{flex:1 1 auto}}
@container sh51-home (max-width:1000px){.sh51-home-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container sh51-home (max-width:640px){.sh51-home-grid{grid-template-columns:minmax(0,1fr);gap:10px}}
@media (prefers-reduced-motion:reduce){.sh51-home *,.sh51-home *::before,.sh51-home *::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}.sh51-cap-chevron{transform:none}}
`;

    function Sh51HomeErrorDetail(error, fallback) {
      if (!error) return fallback;
      if (typeof error === 'string') return sh51ErrorText(error, fallback);
      if (typeof error === 'object') {
        const value = error.message || error.code || error.reason || '';
        return value ? sh51ErrorText(value, fallback) : fallback;
      }
      return fallback;
    }

    function Sh51HomePendingInfo(pending, lang) {
      const L = sh51Lang(lang);
      const total = pending && typeof pending.total === 'number' && Number.isFinite(pending.total) && pending.total >= 0
        ? Math.floor(pending.total) : null;
      const errors = Array.isArray(pending?.errors) ? pending.errors : [];
      const partial = errors.length > 0;
      if (total !== null) {
        const base = L(`待办 ${total} 项`, `${total} pending`);
        return { total, partial, loading: false, text: partial ? base + L(' · 部分未知', ' · partly unknown') : base };
      }
      if (pending?.loading) return { total: null, partial, loading: true, text: L('待办读取中…', 'Loading pending…') };
      if (partial) return { total: null, partial: true, loading: false, text: L('待办部分未知', 'Pending partly unknown') };
      return { total: null, partial: false, loading: false, text: L('待办待读取', 'Pending not loaded') };
    }

    function Sh51HomeCardModel(card, context) {
      const { lang, loading, error, data } = context;
      const L = sh51Lang(lang);
      const staticHelp = sh51Text(lang, card.summary);
      if (loading) return { state: 'loading', value: L('读取中…', 'Reading…'), help: staticHelp, helpKind: 'static' };
      if (error) {
        return {
          state: 'error',
          value: L('快照读取失败', 'Snapshot failed'),
          help: L('摘要暂不可用，请重试刷新。', 'Summary unavailable; retry the refresh.'),
          helpKind: 'state',
        };
      }
      if (card.id === 'h') {
        const summary = data && data.hMemorySummary;
        if (summary && summary.ok === true) {
          const counts = summary.summary && summary.summary.counts;
          const complete = Boolean(counts) && typeof counts === 'object'
            && ['active', 'candidate', 'archived'].every((key) => typeof counts[key] === 'number' && Number.isFinite(counts[key]) && counts[key] >= 0);
          if (!complete) {
            return { state: 'unknown', value: L('摘要不可用', 'Summary unavailable'), help: staticHelp, helpKind: 'static' };
          }
        }
      }
      const join = (value) => {
        if (Array.isArray(value)) {
          return value.filter((item) => item !== null && item !== undefined && item !== '').map((item) => String(item)).join(' · ');
        }
        return value === null || value === undefined ? '' : String(value);
      };
      let model = null;
      try { model = sh51CardModel(card, context); } catch { model = null; }
      let value = join(model && model.value).trim();
      let help = join(model && model.help).trim();
      if (!value && help) { value = help; help = ''; }
      if (help === value) help = '';
      if (value && help.startsWith(value + ' · ')) help = help.slice(value.length + 3);
      if (help === value) help = '';
      if (!value) {
        return { state: 'unknown', value: L('摘要不可用', 'Summary unavailable'), help: staticHelp, helpKind: 'static' };
      }
      let helpKind = help ? 'reader' : 'static';
      if (!help) help = staticHelp;
      if (help === value) help = '';
      return { state: 'ready', value, help, helpKind: help ? helpKind : 'static' };
    }

    function Sh51HomeFilterKeyDown(event) {
      if (!event || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const container = event.currentTarget;
      const current = event.target;
      if (!container || typeof container.querySelectorAll !== 'function') return;
      const buttons = Array.from(container.querySelectorAll('[data-sh51-filter="true"]'));
      const index = buttons.indexOf(current);
      if (index < 0 || buttons.length === 0) return;
      let next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % buttons.length;
      else if (event.key === 'ArrowLeft') next = (index - 1 + buttons.length) % buttons.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      if (next === index) return;
      event.preventDefault();
      if (buttons[next] && typeof buttons[next].focus === 'function') buttons[next].focus();
    }

    function Sh51HomeCard({
      card, lang, t, data, loading, error, call, auth, authLoading, authError,
      reloadAuth, registerEditorGuard, requestAction, scopeKey, onOpenModule, onNeedTarget,
    }) {
      const L = sh51Lang(lang);
      const name = sh51Text(lang, card.name) || card.id;
      const model = Sh51HomeCardModel(card, { t, lang, data, loading, error });
      const titleId = `sh51-home-card-title-${card.id}`;
      const valueId = `sh51-home-card-value-${card.id}`;
      const helpId = `sh51-home-card-help-${card.id}`;
      const letter = typeof card.moduleId === 'string' && /^[A-J]$/.test(card.moduleId) ? card.moduleId : '';
      const canOpen = typeof onOpenModule === 'function';
      const openModule = () => { if (canOpen) onOpenModule(card.id); };
      const settingsLabel = L('模块设置', 'Module settings');
      const cardClass = [
        'sh51-cap',
        model.state === 'loading' ? 'is-loading' : '',
        model.state === 'error' ? 'is-error' : '',
        model.state === 'unknown' ? 'is-unknown' : '',
      ].filter(Boolean).join(' ');
      const mainButton = h('button', {
        type: 'button',
        className: 'sh51-cap-main',
        onClick: openModule,
        disabled: !canOpen,
        'aria-label': `${name} · ${L('打开模块', 'Open module')}`,
        'aria-describedby': model.help ? `${valueId} ${helpId}` : valueId,
      },
      h('span', { className: 'sh51-cap-head' },
        h('span', { className: 'sh51-cap-icon' }, h(Sh51Icon, { name: card.icon || 'info', size: 18 })),
        h('span', { className: 'sh51-cap-titles' },
          h('span', { className: 'sh51-cap-title-row' },
            h('span', { className: 'sh51-cap-title', id: titleId }, name),
            letter ? h('span', { className: 'sh51-cap-module' }, letter) : null)),
        h('span', { className: 'sh51-cap-chevron' }, h(Sh51Icon, { name: 'chevron-right', size: 18 }))),
      h('span', { className: 'sh51-cap-dynamic' },
        h('span', { className: 'sh51-cap-value', id: valueId, title: model.value }, model.value),
        model.help ? h('span', { className: 'sh51-cap-help sh51-visually-hidden', id: helpId }, model.help) : null));
      const more = model.helpKind === 'reader' && model.help
        ? h('details', { className: 'sh51-cap-more' },
            h('summary', { className: 'sh51-cap-more-toggle' }, L('说明', 'Details')),
            h('p', { className: 'sh51-cap-more-copy' }, model.help))
        : null;
      const settingsButton = h('button', {
        type: 'button',
        className: 'sh51-cap-settings',
        onClick: openModule,
        disabled: !canOpen,
        'aria-label': `${name} · ${settingsLabel}`,
      }, h(Sh51Icon, { name: 'settings', size: 13 }), h('span', null, settingsLabel));
      const footer = card.hasQuickAuth === true
        ? h('div', { className: 'sh51-cap-foot sh51-cap-foot--rules' },
            h(Sh51CardPermission, {
              card, lang, data, call, auth, authLoading, authError, reloadAuth,
              registerEditorGuard, requestAction, scopeKey, onOpenModule, onNeedTarget,
            }))
        : h('div', { className: 'sh51-cap-foot sh51-cap-foot--settings' },
            h('span', { className: 'sh51-cap-foot-note' }, L('此模块没有中心快捷规则', 'No central quick rule for this module')),
            settingsButton);
      return h('article', {
        role: 'listitem',
        className: cardClass,
        style: { '--sh51-cap-color': card.color || 'var(--sh51-brand)' },
        'data-sh51-card': card.id,
        'aria-labelledby': titleId,
      }, mainButton, more, footer);
    }

    function Sh51Home({
      lang, t, data, loading, error, call, onRefresh,
      auth, authLoading, authError, reloadAuth, requestAction, registerEditorGuard, scopeKey,
      onOpenModule, onOpenWishes, onOpenSettings, onOpenAll, pending,
      onActivateView, onReloadDefault,
    }) {
      const [category, setCategory] = React.useState('all');
      const L = sh51Lang(lang);
      const cards = Array.isArray(SH51_CARDS) ? SH51_CARDS : [];
      const categories = Array.isArray(SH51_CATEGORIES) ? SH51_CATEGORIES : [];
      const activeCategory = categories.some((item) => item.id === category) ? category : 'all';
      const visibleCards = activeCategory === 'all' ? cards : cards.filter((card) => card.category === activeCategory);
      const totalCount = cards.length;
      const countText = loading
        ? L(`正在读取 ${totalCount} 个能力入口…`, `Loading ${totalCount} capability entries…`)
        : activeCategory === 'all'
          ? L(`${totalCount} 个能力入口`, `${totalCount} capability entries`)
          : L(`显示 ${visibleCards.length} / ${totalCount} 个能力入口`, `Showing ${visibleCards.length} of ${totalCount} capability entries`);
      const needTarget = () => {
        if (typeof onOpenModule === 'function') onOpenModule('console');
        else if (typeof onOpenAll === 'function') onOpenAll();
      };
      const pendingInfo = Sh51HomePendingInfo(pending, lang);
      const view = sh51CurrentView(data);
      const target = sh51CurrentTarget(data);
      const emptyKind = loading || error ? '' : !data ? 'no-data' : !view ? 'no-view' : !target ? 'no-target' : '';
      const directoryFailed = Boolean(data && (!data.consoleDirectory || data.consoleDirectory.ok === false));
      const directoryCode = directoryFailed
        ? sh51ErrorText(data.consoleDirectory?.code || data.consoleDirectory?.message || '', '') : '';
      let emptyTitle = '';
      let emptyCopy = '';
      if (emptyKind === 'no-data') {
        emptyTitle = L('还没有可显示的数据', 'No data is available yet');
        emptyCopy = L('这次读取还没有返回数据。可以重新读取，或先到设置与全部功能查看可用入口。', 'This read has not returned data yet. Reload, or open Settings and All features to see available entries.');
      } else if (emptyKind === 'no-view') {
        if (directoryFailed) {
          emptyTitle = L('个体目录暂不可读', 'Individual directory is unavailable');
          emptyCopy = L('这次读取没有拿到可靠的个体目录。仍可打开设置（总控台 / 授权 / 备份）或浏览全部功能。', 'This read did not return a reliable individual directory. You can still open Settings (Control centre / Authorizations / Backup) or All features.');
        } else {
          emptyTitle = L('尚未选择当前个体', 'No individual selected yet');
          emptyCopy = L(`请先在设置的总控台选择或接入一个个体；下方 ${totalCount} 个能力入口始终可以进入。`, `Choose or connect an individual in the Control centre first. The ${totalCount} capability entries below stay available.`);
        }
      } else if (emptyKind === 'no-target') {
        emptyTitle = L('当前视图没有可靠的目标个体', 'The current view has no reliable target individual');
        emptyCopy = L('不会自动回退到其他个体，也不会猜测通道去修改规则。请到设置的总控台重新选择或处理失效绑定；卡片仍可浏览，导航保持可用。', 'It does not fall back to another individual or guess a channel for rule edits. Re-select or resolve the binding in the Control centre under Settings; cards stay browsable and navigation remains available.');
      }
      const emptyActions = [];
      if (emptyKind) {
        if (typeof onOpenModule === 'function') {
          emptyActions.push(h(Sh51Button, {
            key: 'console', variant: emptyActions.length === 0 ? 'primary' : 'secondary', size: 'sm', icon: 'grid',
            onClick: () => onOpenModule('console'),
          }, L('打开总控台', 'Open Control centre')));
        }
        if (typeof onOpenSettings === 'function') {
          emptyActions.push(h(Sh51Button, {
            key: 'settings', variant: emptyActions.length === 0 ? 'primary' : 'secondary', size: 'sm', icon: 'settings',
            onClick: onOpenSettings,
          }, L('设置', 'Settings')));
        }
        if (typeof onOpenAll === 'function') {
          emptyActions.push(h(Sh51Button, {
            key: 'all', variant: emptyActions.length === 0 ? 'primary' : 'secondary', size: 'sm', icon: 'all',
            onClick: onOpenAll,
          }, L('全部功能', 'All features')));
        }
        if (emptyKind === 'no-data' && typeof onRefresh === 'function') {
          emptyActions.push(h(Sh51Button, {
            key: 'reload', variant: 'ghost', size: 'sm', icon: 'refresh', disabled: loading,
            onClick: onRefresh,
          }, L('重新读取', 'Reload')));
        }
      }
      const errorActions = [];
      if (error && !loading) {
        if (typeof onRefresh === 'function') {
          errorActions.push(h(Sh51Button, {
            key: 'retry', variant: 'primary', size: 'sm', icon: 'refresh', disabled: loading, onClick: onRefresh,
          }, L('重试读取', 'Retry')));
        }
        if (typeof onOpenSettings === 'function') {
          errorActions.push(h(Sh51Button, {
            key: 'settings', variant: 'secondary', size: 'sm', icon: 'settings', onClick: onOpenSettings,
          }, L('设置', 'Settings')));
        }
        if (typeof onOpenAll === 'function') {
          errorActions.push(h(Sh51Button, {
            key: 'all', variant: 'secondary', size: 'sm', icon: 'all', onClick: onOpenAll,
          }, L('全部功能', 'All features')));
        }
      }
      const quickActions = [];
      if (typeof onOpenWishes === 'function') {
        quickActions.push(h(Sh51Button, {
          key: 'wishes', variant: 'ghost', size: 'sm', icon: 'wishes', onClick: onOpenWishes,
        }, `${L('许愿箱', 'Wish box')} · ${pendingInfo.text}`));
      } else {
        quickActions.push(h('span', { key: 'wishes', className: 'sh51-chip' },
          h(Sh51Icon, { name: 'wishes', size: 13 }), `${L('许愿箱', 'Wish box')} · ${pendingInfo.text}`));
      }
      if (typeof onOpenSettings === 'function') {
        quickActions.push(h(Sh51Button, {
          key: 'settings', variant: 'ghost', size: 'sm', icon: 'settings', onClick: onOpenSettings,
        }, L('设置 · 总控台 / 授权 / 备份', 'Settings · Control centre / Authorizations / Backup')));
      }
      if (typeof onOpenAll === 'function') {
        quickActions.push(h(Sh51Button, {
          key: 'all', variant: 'ghost', size: 'sm', icon: 'all', onClick: onOpenAll,
        }, L('全部功能', 'All features')));
      }
      const heroProps = {
        lang, t, data, call, onRefresh, onActivateView, requestAction,
        auth, authLoading, authError, reloadAuth, pending, onOpenWishes,
        onOpenModule, registerEditorGuard, scopeKey,
      };
      if (typeof onReloadDefault === 'function') heroProps.onReloadDefault = onReloadDefault;
      return h(React.Fragment, null,
        h('style', null, SH51_HOME_STYLE),
        h(Sh51Hero, heroProps),
        h('div', { className: 'sh51-home' },
          error && !loading
            ? h(Sh51Note, { tone: 'error', icon: 'alert', role: 'alert', className: 'sh51-home-alert' },
                h('div', null,
                  h('strong', { className: 'sh51-home-alert-title' }, L('首页数据读取失败', 'Home data could not be loaded')),
                  h('p', { className: 'sh51-home-alert-copy' },
                    Sh51HomeErrorDetail(error, L('读取失败，原因未提供。', 'Read failed; no reason was provided.'))),
                  errorActions.length ? h('div', { className: 'sh51-home-alert-actions' }, ...errorActions) : null))
            : null,
          emptyKind
            ? h(Sh51Empty, { icon: emptyKind === 'no-data' ? 'page' : 'user', title: emptyTitle, copy: emptyCopy },
                directoryCode ? h('p', { className: 'sh51-home-empty-meta' }, `${L('原因代码：', 'Reason code: ')}${directoryCode}`) : null,
                emptyActions.length ? h('div', { className: 'sh51-home-empty-actions' }, ...emptyActions) : null)
            : null,
          h('section', { className: 'sh51-home-modules', 'aria-labelledby': 'sh51-home-modules-title' },
            h('div', { className: 'sh51-home-sectionhead' },
              h('div', { className: 'sh51-home-sectionhead-main' },
                h('h2', { className: 'sh51-home-title', id: 'sh51-home-modules-title' }, L('模块与授权', 'Modules & permissions')),
                h('p', { className: 'sh51-home-count', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }, countText)),
              h('div', { className: 'sh51-home-tools' },
                h('div', {
                  className: 'sh51-home-filters', role: 'group', 'aria-label': L('能力分类筛选', 'Filter capability categories'),
                  onKeyDown: Sh51HomeFilterKeyDown,
                },
                  ...categories.map((item) => h('button', {
                    key: item.id, type: 'button', className: 'sh51-home-filter', 'data-sh51-filter': 'true',
                    'aria-pressed': activeCategory === item.id, 'aria-controls': 'sh51-home-grid',
                    onClick: () => setCategory(item.id),
                  }, sh51CategoryLabel(item.id, lang)))))),
            h('div', {
              className: 'sh51-home-grid', id: 'sh51-home-grid', role: 'list',
              'aria-label': L('能力模块列表', 'Capability modules'), 'aria-busy': loading ? 'true' : undefined,
            },
              ...visibleCards.map((card) => h(Sh51HomeCard, {
                key: card.id, card, lang, t, data, loading, error, call, auth, authLoading, authError,
                reloadAuth, registerEditorGuard, requestAction, scopeKey, onOpenModule, onNeedTarget: needTarget,
              })))),
          quickActions.length
            ? h('div', { className: 'sh51-home-quick', role: 'group', 'aria-label': L('常用入口', 'Common entries') },
                h('span', { className: 'sh51-home-quick-title' },
                  h(Sh51Icon, { name: 'more', size: 15 }), L('常用入口', 'Common entries')),
                h('div', { className: 'sh51-home-quick-actions' }, ...quickActions))
            : null));
    }
