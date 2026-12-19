window.__ModuleLoader__.load({
  id: 'dsh-whale-soulheart',

  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'soulheartPrototype';
    const MODULES = [
  {
    "id": "A",
    "slug": "rhythm",
    "name": {
      "zh": "作息与心跳",
      "en": "Routines & heartbeat"
    },
    "summary": {
      "zh": "约定睡眠与清醒时段，并按随机间隔预约下一次心跳。",
      "en": "Sleep and wake windows, with a heartbeat scheduled at random intervals."
    },
    "state": "documented",
    "requiresMemory": false
  },
  {
    "id": "B",
    "slug": "dreams",
    "name": {
      "zh": "梦与睡眠",
      "en": "Dreams & sleep"
    },
    "summary": {
      "zh": "在睡眠时段做梦，醒来后记录梦与睡眠质量。",
      "en": "Dreams during sleep, recorded on waking with sleep quality."
    },
    "state": "documented",
    "requiresMemory": false
  },
  {
    "id": "C",
    "slug": "mood",
    "name": {
      "zh": "心情",
      "en": "Mood"
    },
    "summary": {
      "zh": "记录当天心情，让它随经历和梦境变化，并延续到第二天。",
      "en": "A mood record that can change with the day and carry into tomorrow."
    },
    "state": "documented",
    "requiresMemory": false
  },
  {
    "id": "D",
    "slug": "small-days",
    "name": {
      "zh": "小日子",
      "en": "Small days"
    },
    "summary": {
      "zh": "今天给自己留一件小事，再留一个明天想问的问题。",
      "en": "One small plan for today and one question for tomorrow."
    },
    "state": "documented",
    "requiresMemory": false
  },
  {
    "id": "E",
    "slug": "dates",
    "name": {
      "zh": "纪念日",
      "en": "Dates"
    },
    "summary": {
      "zh": "用 dates 记录生日、纪念日、截止日等重要的日子。",
      "en": "Important days kept in the dates list."
    },
    "state": "documented",
    "requiresMemory": false
  },
  {
    "id": "F",
    "slug": "diary",
    "name": {
      "zh": "日记",
      "en": "Diary"
    },
    "summary": {
      "zh": "在愿意时用 memory_save 写一篇给自己的日记。",
      "en": "A diary entry written with memory_save when the assistant wants to."
    },
    "state": "documented",
    "requiresMemory": true
  },
  {
    "id": "G",
    "slug": "style",
    "name": {
      "zh": "主动沟通风格",
      "en": "Proactive style"
    },
    "summary": {
      "zh": "约定平时、想念、疲倦时的间隔与表达方式。",
      "en": "Preferred pacing and tone for proactive messages."
    },
    "state": "documented",
    "requiresMemory": false
  },
  {
    "id": "H",
    "slug": "memory",
    "name": {
      "zh": "记忆联动",
      "en": "Memory integration"
    },
    "summary": {
      "zh": "按需检索记忆，并在睡前写一条当天小记。",
      "en": "On-demand memory recall and an optional nightly note."
    },
    "state": "documented",
    "requiresMemory": true
  }
];
    const VERSION = "3.3.0";

    const DICTIONARY = {
      zh: {
        nav: 'Soulheart',
        'panel.aria': 'Soulheart 只读原型',
        'header.kicker': 'DSH 原生插件 · 第一版原型',
        'header.title': 'Soulheart',
        'header.lead': '陪伴与成长框架的可运行界面骨架。',
        'header.badge': '只读原型',
        'notice.title': '尚未连接状态源',
        'notice.body': '当前只展示明确的空状态：没有读取 rhythm.json，没有创建定时任务，也没有写入任何用户状态。',
        'tabs.aria': 'Soulheart 页面',
        'tab.overview': '总览',
        'tab.modules': '模块',
        'overview.title': '总览',
        'overview.subtitle': '界面骨架已经可以运行，但还没有连接陪伴数据。',
        'card.today': '今日状态',
        'card.today.help': '尚未读取 rhythm.json',
        'card.heartbeat': '心跳状态',
        'card.heartbeat.help': '尚未接入调度，也没有创建或修改定时任务',
        'card.dream': '梦境状态',
        'card.dream.help': '尚未连接状态源',
        'card.mood': '心情状态',
        'card.mood.help': '尚未连接状态源',
        'card.dates': '纪念日概览',
        'card.dates.help': '尚未连接状态源',
        'card.modules': '模块启用情况',
        'card.modules.help': '尚未读取模块配置；下方只展示定义',
        'value.notConnected': '未连接',
        'value.noRecords': '暂无记录',
        'scope.title': '这一版原型做什么',
        'scope.one': 'DSH 插件入口、侧栏图标与原生主面板',
        'scope.two': '总览空状态与 A–H 模块定义列表',
        'scope.three': '可禁用、卸载并重新加载的插件资源',
        'limits.title': '尚未接入',
        'limits.one': '状态文件读写、模块开关与心跳调度',
        'limits.two': '记忆、日记、梦境与纪念日提醒',
        'limits.three': 'Phase 0 的作用域与可靠性决策',
        'footnote': '数据源未连接 · 所有状态均为空状态，不含演示数据。',
        'modules.title': 'A–H 模块',
        'modules.subtitle': '这里展示模块定义与实现状态，不代表它们已启用或可用。',
        'modules.connected': '模块启用状态：未连接',
        'module.status': '文档协议 · 未接入',
        'module.memory': '需要可选的 dsh-memory-engine；本原型未读取',
        'modules.limit': '模块开关、状态读写与真实心跳不在第一版原型范围内。',
      },
      en: {
        nav: 'Soulheart',
        'panel.aria': 'Soulheart read-only prototype',
        'header.kicker': 'Native DSH plugin · first prototype',
        'header.title': 'Soulheart',
        'header.lead': 'A runnable interface skeleton for the companionship and growth framework.',
        'header.badge': 'Read-only prototype',
        'notice.title': 'No state source connected',
        'notice.body': 'Only explicit empty states are shown. No rhythm.json was read, no scheduled task was created, and no user state was written.',
        'tabs.aria': 'Soulheart pages',
        'tab.overview': 'Overview',
        'tab.modules': 'Modules',
        'overview.title': 'Overview',
        'overview.subtitle': 'The interface skeleton runs, but no companionship data is connected yet.',
        'card.today': 'Today',
        'card.today.help': 'rhythm.json has not been read',
        'card.heartbeat': 'Heartbeat',
        'card.heartbeat.help': 'Scheduling is not connected; no task was created or changed',
        'card.dream': 'Dream',
        'card.dream.help': 'No state source connected',
        'card.mood': 'Mood',
        'card.mood.help': 'No state source connected',
        'card.dates': 'Dates',
        'card.dates.help': 'No state source connected',
        'card.modules': 'Enabled modules',
        'card.modules.help': 'Module settings are not connected; definitions are shown in the Modules tab',
        'value.notConnected': 'Not connected',
        'value.noRecords': 'No records',
        'scope.title': 'What this prototype does',
        'scope.one': 'A DSH plugin entry, sidebar icon, and native main panel',
        'scope.two': 'Empty Overview states and the A–H module definition list',
        'scope.three': 'Plugin resources that can be disabled, unloaded, and reloaded',
        'limits.title': 'Not connected yet',
        'limits.one': 'State file access, module toggles, and heartbeat scheduling',
        'limits.two': 'Memory, diary, dream, or date reminders',
        'limits.three': 'Phase 0 scope and reliability decisions',
        'footnote': 'No data source connected · every status is an empty state, with no sample data.',
        'modules.title': 'A–H modules',
        'modules.subtitle': 'These are module definitions and implementation states; they do not imply a module is enabled or available.',
        'modules.connected': 'Module enablement: not connected',
        'module.status': 'Documented · not connected',
        'module.memory': 'Requires optional dsh-memory-engine; this prototype does not read it',
        'modules.limit': 'Module toggles, state access, and real heartbeats are outside this first prototype.',
      },
    };

    const STYLE = `
.soulheart-panel{height:100%;overflow-y:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.soulheart-wrap{max-width:1080px;margin:0 auto;padding:32px clamp(16px,4vw,40px) 60px;box-sizing:border-box}
.soulheart-header{display:flex;align-items:flex-start;gap:16px;flex-wrap:wrap}
.soulheart-mark{flex:none;width:48px;height:48px;border-radius:15px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-brand-primary)}
.soulheart-header-main{flex:1;min-width:220px}
.soulheart-kicker{font-size:12px;line-height:1.4;letter-spacing:.06em;color:var(--dsw-alias-label-secondary);text-transform:uppercase}
.soulheart-title{margin:2px 0 0;font-size:30px;line-height:1.18;font-weight:650;letter-spacing:-.02em}
.soulheart-lead{margin:7px 0 0;font-size:14px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.soulheart-badge{display:inline-flex;align-items:center;align-self:flex-start;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);padding:4px 10px;font-size:12px;line-height:1.4;font-weight:600;white-space:nowrap}
.soulheart-notice{margin:24px 0 0;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);display:flex;gap:12px;align-items:flex-start}
.soulheart-notice-dot{flex:none;width:9px;height:9px;margin-top:6px;border-radius:50%;background:var(--dsw-alias-state-warn-primary)}
.soulheart-notice-title{font-weight:650;font-size:13px;line-height:1.5}
.soulheart-notice-body{margin-top:2px;font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.soulheart-tabs{display:flex;gap:4px;flex-wrap:wrap;margin:26px 0 22px;padding-bottom:8px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.soulheart-tab{appearance:none;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:600;line-height:1.4;padding:8px 14px;border-radius:9px;cursor:pointer}
.soulheart-tab:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.soulheart-tab[aria-selected="true"]{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary)}
.soulheart-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.soulheart-section-head{margin:0 0 14px}
.soulheart-section-title{margin:0;font-size:20px;line-height:1.3;font-weight:650;letter-spacing:-.01em}
.soulheart-section-sub{margin:5px 0 0;font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.soulheart-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:12px}
.soulheart-card{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:16px;min-height:118px;box-sizing:border-box}
.soulheart-card-label{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.soulheart-card-value{margin:8px 0 0;font-size:21px;line-height:1.25;font-weight:650;letter-spacing:-.01em}
.soulheart-card-help{margin:5px 0 0;font-size:12px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.soulheart-two-col{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr));gap:12px;margin-top:18px}
.soulheart-list-card{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:16px 18px}
.soulheart-list-title{margin:0 0 8px;font-size:13px;font-weight:650}
.soulheart-list{margin:0;padding:0;list-style:none}
.soulheart-list li{position:relative;padding:4px 0 4px 15px;font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.soulheart-list li::before{content:"";position:absolute;left:1px;top:12px;width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-label-secondary);opacity:.7}
.soulheart-footnote{margin:24px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.soulheart-module-note{display:inline-flex;align-items:center;gap:8px;margin:0 0 12px;padding:7px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.soulheart-module-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:12px}
.soulheart-module{display:flex;flex-direction:column;gap:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:16px;min-height:168px;box-sizing:border-box}
.soulheart-module-head{display:flex;align-items:center;gap:10px}
.soulheart-letter{flex:none;width:30px;height:30px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700}
.soulheart-module-name{font-size:14px;line-height:1.4;font-weight:650}
.soulheart-module-copy{flex:1;margin:0;font-size:12.5px;line-height:1.65;color:var(--dsw-alias-label-secondary)}
.soulheart-pill{display:inline-flex;align-self:flex-start;align-items:center;padding:4px 9px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1.4;font-weight:600}
.soulheart-memory-note{font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.soulheart-module-foot{display:flex;flex-direction:column;gap:6px}
.soulheart-module-limit{margin:16px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
@media (max-width:640px){.soulheart-wrap{padding:22px 16px 40px}.soulheart-title{font-size:26px}.soulheart-header{gap:12px}.soulheart-mark{width:42px;height:42px;border-radius:13px}.soulheart-notice{padding:12px 13px}.soulheart-card{min-height:108px;padding:14px}.soulheart-module{min-height:0}.soulheart-card-value{font-size:19px}}
`;

    const HEART_PATH = 'M32 55C15 43 7 33 7 22C7 13 14 7 22 7C27 7 30 10 32 14C34 10 37 7 42 7C50 7 57 13 57 22C57 33 49 43 32 55Z';

    function Mark({ size = 26 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 64 64',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('path', {
          d: HEART_PATH,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 4.5,
          strokeLinejoin: 'round',
        }),
      );
    }

    function SidebarIcon({ size = 16, active = false }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 64 64',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('path', {
          d: HEART_PATH,
          fill: active ? 'currentColor' : 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 0 : 4.5,
          strokeLinejoin: 'round',
        }),
      );
    }

    function useActiveLocale(ctx) {
      return React.useSyncExternalStore(
        (listener) => ctx.locale.subscribe(listener),
        () => ctx.locale.getSnapshot(),
      ).active;
    }

    function Notice({ t }) {
      return h(
        'div',
        { className: 'soulheart-notice', role: 'status' },
        h('span', { className: 'soulheart-notice-dot', 'aria-hidden': true }),
        h(
          'div',
          null,
          h('div', { className: 'soulheart-notice-title' }, t('notice.title')),
          h('div', { className: 'soulheart-notice-body' }, t('notice.body')),
        ),
      );
    }

    function Card({ label, value, help }) {
      return h(
        'div',
        { className: 'soulheart-card' },
        h('div', { className: 'soulheart-card-label' }, label),
        h('div', { className: 'soulheart-card-value' }, value),
        h('div', { className: 'soulheart-card-help' }, help),
      );
    }

    function Overview({ t }) {
      const cards = [
        ['card.today', 'value.notConnected', 'card.today.help'],
        ['card.heartbeat', 'value.notConnected', 'card.heartbeat.help'],
        ['card.dream', 'value.noRecords', 'card.dream.help'],
        ['card.mood', 'value.noRecords', 'card.mood.help'],
        ['card.dates', 'value.noRecords', 'card.dates.help'],
        ['card.modules', 'value.notConnected', 'card.modules.help'],
      ];

      return h(
        'div',
        { role: 'tabpanel', id: 'soulheart-tab-overview', 'aria-labelledby': 'soulheart-tab-button-overview' },
        h(
          'div',
          { className: 'soulheart-section-head' },
          h('h2', { className: 'soulheart-section-title' }, t('overview.title')),
          h('p', { className: 'soulheart-section-sub' }, t('overview.subtitle')),
        ),
        h(
          'div',
          { className: 'soulheart-grid' },
          cards.map(([label, value, help]) =>
            h(Card, { key: label, label: t(label), value: t(value), help: t(help) }),
          ),
        ),
        h(
          'div',
          { className: 'soulheart-two-col' },
          h(
            'div',
            { className: 'soulheart-list-card' },
            h('h3', { className: 'soulheart-list-title' }, t('scope.title')),
            h(
              'ul',
              { className: 'soulheart-list' },
              h('li', null, t('scope.one')),
              h('li', null, t('scope.two')),
              h('li', null, t('scope.three')),
            ),
          ),
          h(
            'div',
            { className: 'soulheart-list-card' },
            h('h3', { className: 'soulheart-list-title' }, t('limits.title')),
            h(
              'ul',
              { className: 'soulheart-list' },
              h('li', null, t('limits.one')),
              h('li', null, t('limits.two')),
              h('li', null, t('limits.three')),
            ),
          ),
        ),
        h('p', { className: 'soulheart-footnote' }, t('footnote')),
      );
    }

    function Modules({ t, lang }) {
      const moduleLanguage = lang === 'zh' ? 'zh' : 'en';

      return h(
        'div',
        { role: 'tabpanel', id: 'soulheart-tab-modules', 'aria-labelledby': 'soulheart-tab-button-modules' },
        h(
          'div',
          { className: 'soulheart-section-head' },
          h('h2', { className: 'soulheart-section-title' }, t('modules.title')),
          h('p', { className: 'soulheart-section-sub' }, t('modules.subtitle')),
        ),
        h('div', { className: 'soulheart-module-note' }, t('modules.connected')),
        h(
          'div',
          { className: 'soulheart-module-grid' },
          MODULES.map((module) =>
            h(
              'article',
              { key: module.id, className: 'soulheart-module' },
              h(
                'div',
                { className: 'soulheart-module-head' },
                h('span', { className: 'soulheart-letter', 'aria-hidden': true }, module.id),
                h('div', { className: 'soulheart-module-name' }, module.name[moduleLanguage]),
              ),
              h('p', { className: 'soulheart-module-copy' }, module.summary[moduleLanguage]),
              h(
                'div',
                { className: 'soulheart-module-foot' },
                h('span', { className: 'soulheart-pill' }, t('module.status')),
                module.requiresMemory
                  ? h('span', { className: 'soulheart-memory-note' }, t('module.memory'))
                  : null,
              ),
            ),
          ),
        ),
        h('p', { className: 'soulheart-module-limit' }, t('modules.limit')),
      );
    }

    function Dashboard({ t, lang }) {
      const [tab, setTab] = React.useState('overview');
      const isOverview = tab === 'overview';

      return h(
        'div',
        { className: 'soulheart-panel', 'aria-label': t('panel.aria') },
        h('style', null, STYLE),
        h(
          'div',
          { className: 'soulheart-wrap' },
          h(
            'header',
            { className: 'soulheart-header' },
            h('div', { className: 'soulheart-mark' }, h(Mark, { size: 27 })),
            h(
              'div',
              { className: 'soulheart-header-main' },
              h('div', { className: 'soulheart-kicker' }, t('header.kicker')),
              h('h1', { className: 'soulheart-title' }, t('header.title')),
              h('p', { className: 'soulheart-lead' }, t('header.lead')),
            ),
            h('span', { className: 'soulheart-badge' }, t('header.badge') + ' · ' + VERSION),
          ),
          h(Notice, { t }),
          h(
            'div',
            { className: 'soulheart-tabs', role: 'tablist', 'aria-label': t('tabs.aria') },
            h(
              'button',
              {
                type: 'button',
                id: 'soulheart-tab-button-overview',
                role: 'tab',
                className: 'soulheart-tab',
                'aria-selected': isOverview,
                'aria-controls': 'soulheart-tab-overview',
                onClick: () => setTab('overview'),
              },
              t('tab.overview'),
            ),
            h(
              'button',
              {
                type: 'button',
                id: 'soulheart-tab-button-modules',
                role: 'tab',
                className: 'soulheart-tab',
                'aria-selected': !isOverview,
                'aria-controls': 'soulheart-tab-modules',
                onClick: () => setTab('modules'),
              },
              t('tab.modules'),
            ),
          ),
          isOverview ? h(Overview, { t }) : h(Modules, { t, lang }),
        ),
      );
    }

    const plugin = {
      name: 'soulheart-prototype-client',

      inject: ['slots', 'locale'],

      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARY), 'soulheart.locale');
        const t = ctx.locale.bind(NS);

        function SoulheartPanel() {
          const active = useActiveLocale(ctx);
          const lang = typeof active === 'string' && active.toLowerCase().startsWith('zh') ? 'zh' : 'en';
          return h(Dashboard, { t, lang });
        }

        ctx.effect(
          () =>
            ctx.slots.inject('main', () =>
              ctx.slots.register({ name: 'main', key: 'soulheart' }, SoulheartPanel),
            ),
          'soulheart.main',
        );

        ctx.effect(
          () =>
            ctx.slots.inject('sidebar.panellist', () =>
              ctx.slots.register(
                {
                  name: 'sidebar.panellist',
                  id: 'soulheart',
                  order: 20,
                  label: () => t('nav'),
                },
                SidebarIcon,
              ),
            ),
          'soulheart.sidebar',
        );
      },
    };

    return plugin;
  },
});
