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
    const VERSION = "3.4.0";

    const DICTIONARY = {
      zh: {
        nav: 'Soulheart',
        'panel.aria': 'Soulheart 只读状态面板',
        'header.kicker': 'DSH 原生插件 · 状态只读',
        'header.title': 'Soulheart',
        'header.lead': '真实状态接入与心跳观测。',
        'header.badge': '只读',
        'notice.loadingTitle': '正在读取状态…',
        'notice.loadingBody': '正在通过 Soulheart Host 服务读取 rhythm.json 与心跳任务。',
        'notice.okTitle': '已读取真实状态',
        'notice.okBody': '内容来自已定位的 rhythm.json；插件只读，不写入用户状态。梦境等由 AI 生成的内容不代表你的陈述。',
        'notice.unconfiguredTitle': '尚未配置数据源',
        'notice.unconfiguredBody': '未找到可读取的 rhythm.json 路径。插件不会创建默认状态。',
        'notice.missingTitle': '没有找到 rhythm.json',
        'notice.missingBody': '数据源已定位，但文件不存在；插件不会创建默认文件。',
        'notice.invalidJsonTitle': 'rhythm.json 格式错误',
        'notice.invalidJsonBody': '文件不是合法 JSON，未显示任何状态内容。请修复后再刷新。',
        'notice.invalidShapeTitle': 'rhythm.json 字段校验失败',
        'notice.invalidShapeBody': '文件缺少必需字段或字段格式不符，未显示部分状态。',
        'notice.issuePath': '问题字段：',
        'notice.incompatibleTitle': 'rhythm.json 版本不兼容',
        'notice.incompatibleBody': '发现未支持的 schema_version；插件没有猜测内容，也没有展示部分状态。',
        'notice.unreadableTitle': 'rhythm.json 读取失败',
        'notice.unreadableBody': '数据源存在，但当前无法读取；没有显示替代数据或默认状态。',
        'notice.rpcTitle': '状态服务未连接',
        'notice.rpcBody': '无法调用 Soulheart Host 服务；当前不显示任何模拟状态。',
        'refresh': '刷新',
        'refreshing': '读取中…',
        'tabs.aria': 'Soulheart 页面',
        'tab.overview': '总览',
        'tab.modules': '模块',
        'overview.title': '总览',
        'overview.subtitle': '来自 Host 只读服务的状态；读取失败时不会显示默认值。',
        'card.source': '数据源连接',
        'card.rhythm': 'rhythm.json 读取状态',
        'card.today': '今日状态',
        'card.heartbeat': '心跳任务',
        'card.delivery': '最近投递',
        'card.dream': '梦境状态',
        'card.mood': '心情状态',
        'card.dates': '纪念日概览',
        'card.modules': '模块启用情况',
        'value.loading': '读取中…',
        'value.connected': '已连接',
        'value.disconnected': '未连接',
        'value.unconfigured': '未配置',
        'value.readOk': '读取成功',
        'value.missing': '文件不存在',
        'value.invalidJson': 'JSON 格式错误',
        'value.invalidShape': '字段校验失败',
        'value.incompatible': '版本不兼容',
        'value.unreadable': '读取失败',
        'value.unavailable': '不可用',
        'value.unverified': '未确认',
        'value.notRead': '未读取',
        'value.noRecord': '暂无记录',
        'value.noMatch': '未找到任务',
        'heartbeat.status.active': '已启用',
        'heartbeat.status.paused': '已暂停',
        'heartbeat.status.ended': '已结束',
        'heartbeat.status.unknown': '未知状态',
        'heartbeat.next': '下一次',
        'heartbeat.lastDelivery': '最近投递',
        'heartbeat.none': '没有下一次计划时间',
        'heartbeat.matchShort': '归属：协议特征匹配',
        'heartbeat.matchTitle': '心跳任务',
        'heartbeat.panelSubtitle': '只查询宿主已有任务；不创建、不续期、不修改。',
        'heartbeat.ownership': '归属：按 Soulheart 协议特征匹配（任务 ID 出现在自身提示词、提及 rhythm.json、含 Soulheart 标记）',
        'heartbeat.unavailable': '当前 DSH 没有提供 schedule 服务，无法查询心跳任务。',
        'heartbeat.error': '心跳任务查询失败；没有显示其他任务。',
        'heartbeat.unverified': '没有满足三项协议特征、可确认归属的任务；不会展示其他任务。',
        'heartbeat.deliveryCaveat': '“已投递”只表示消息进入会话收件箱，不代表 AI 已完成这一轮。本阶段不验证模型执行结果。',
        'delivery.none': '暂无投递记录',
        'delivery.caveat': '已投递到会话，不代表 AI 已完成这一轮',
        'dream.note': '来自 rhythm.json；可能是 AI 生成内容，不代表用户陈述。',
        'mood.note': '来自 rhythm.json 的状态记录。',
        'sleep.window': '作息',
        'today.plan': '今日小计划',
        'dates.count': '{count} 条',
        'dates.upcoming': '最近：',
        'dates.noneUpcoming': '暂无即将到来的纪念日',
        'source.none': '未定位到数据源',
        'source.readOnly': '只读',
        'source.lastRead': '最近读取',
        'source.workspace': 'DSH 默认工作区',
        'source.checkoutParent': '仓库所在工作区',
        'source.environment': '环境变量指定',
        'scope.title': '这一版原型做什么',
        'scope.one': '读取真实 rhythm.json，并以只读状态卡展示',
        'scope.two': '区分未配置、缺失、格式错误、字段错误、版本不兼容与读取失败',
        'scope.three': '查询符合 Soulheart 协议特征的心跳任务，不写入宿主任务',
        'limits.title': '仍未接入',
        'limits.one': '状态编辑、模块开关与自动续期任务',
        'limits.two': '记忆、日记与各类提醒',
        'limits.three': 'Phase 0 的作用域与可靠性决策',
        'footnote': '只读状态服务 · 不写入 rhythm.json · 心跳查询不改变任务',
        'lastLoaded': '读取于',
        'modules.title': 'A–H 模块',
        'modules.subtitle': '这里展示模块定义与实现状态，不代表它们已启用或可用。',
        'modules.connected': '模块启用状态：rhythm.json 不包含该信息，暂不能判定',
        'module.status': '文档协议 · 未接入',
        'module.memory': '需要可选的 dsh-memory-engine；本原型未读取',
        'modules.limit': '模块开关与 A–H 业务不在本阶段范围内。',
        'request.error': '状态读取失败',
      },
      en: {
        nav: 'Soulheart',
        'panel.aria': 'Soulheart read-only state panel',
        'header.kicker': 'Native DSH plugin · read-only state',
        'header.title': 'Soulheart',
        'header.lead': 'Real state access and heartbeat observation.',
        'header.badge': 'Read only',
        'notice.loadingTitle': 'Reading state…',
        'notice.loadingBody': 'The Soulheart Host service is reading rhythm.json and scheduled tasks.',
        'notice.okTitle': 'Real state loaded',
        'notice.okBody': 'Content comes from the located rhythm.json; the plugin is read-only and does not write user state. AI-generated content such as dreams is not a statement by the user.',
        'notice.unconfiguredTitle': 'No data source configured',
        'notice.unconfiguredBody': 'No rhythm.json path could be found. The plugin will not create a default state.',
        'notice.missingTitle': 'rhythm.json was not found',
        'notice.missingBody': 'The data source path is known, but the file does not exist. The plugin will not create a default file.',
        'notice.invalidJsonTitle': 'rhythm.json is not valid JSON',
        'notice.invalidJsonBody': 'No state content is shown. Fix the file and refresh.',
        'notice.invalidShapeTitle': 'rhythm.json failed validation',
        'notice.invalidShapeBody': 'Required fields are missing or a field has the wrong format. No partial state is shown.',
        'notice.issuePath': 'Fields: ',
        'notice.incompatibleTitle': 'rhythm.json version is not supported',
        'notice.incompatibleBody': 'An unsupported schema_version was found. The plugin did not guess or show partial state.',
        'notice.unreadableTitle': 'Could not read rhythm.json',
        'notice.unreadableBody': 'The data source exists but is not readable right now. No substitute or default state is shown.',
        'notice.rpcTitle': 'State service not connected',
        'notice.rpcBody': 'The Soulheart Host service could not be called. No simulated state is displayed.',
        'refresh': 'Refresh',
        'refreshing': 'Reading…',
        'tabs.aria': 'Soulheart pages',
        'tab.overview': 'Overview',
        'tab.modules': 'Modules',
        'overview.title': 'Overview',
        'overview.subtitle': 'State from the read-only Host service. No defaults are displayed when a read fails.',
        'card.source': 'Data source connection',
        'card.rhythm': 'rhythm.json read status',
        'card.today': 'Today',
        'card.heartbeat': 'Heartbeat task',
        'card.delivery': 'Last delivery',
        'card.dream': 'Dream',
        'card.mood': 'Mood',
        'card.dates': 'Dates',
        'card.modules': 'Enabled modules',
        'value.loading': 'Reading…',
        'value.connected': 'Connected',
        'value.disconnected': 'Not connected',
        'value.unconfigured': 'Not configured',
        'value.readOk': 'Read successfully',
        'value.missing': 'File not found',
        'value.invalidJson': 'Invalid JSON',
        'value.invalidShape': 'Validation failed',
        'value.incompatible': 'Unsupported version',
        'value.unreadable': 'Read failed',
        'value.unavailable': 'Unavailable',
        'value.unverified': 'Unconfirmed',
        'value.notRead': 'Not read',
        'value.noRecord': 'No records',
        'value.noMatch': 'No task found',
        'heartbeat.status.active': 'Active',
        'heartbeat.status.paused': 'Paused',
        'heartbeat.status.ended': 'Ended',
        'heartbeat.status.unknown': 'Unknown',
        'heartbeat.next': 'Next',
        'heartbeat.lastDelivery': 'Last delivery',
        'heartbeat.none': 'No next scheduled time',
        'heartbeat.matchShort': 'Ownership: protocol signature match',
        'heartbeat.matchTitle': 'Heartbeat task',
        'heartbeat.panelSubtitle': 'Reads existing host tasks only; does not create, renew, or modify them.',
        'heartbeat.ownership': 'Ownership: matched by Soulheart protocol signatures (the task id appears in its own prompt, rhythm.json is referenced, and a Soulheart marker is present)',
        'heartbeat.unavailable': 'The current DSH has no schedule service available, so heartbeat tasks cannot be queried.',
        'heartbeat.error': 'Heartbeat task query failed; no other tasks are displayed.',
        'heartbeat.unverified': 'No task passed all three protocol signatures with a confirmable relation; other tasks are not displayed.',
        'heartbeat.deliveryCaveat': '“Delivered” only means the message entered the session inbox, not that the AI finished the turn. This phase does not verify model execution.',
        'delivery.none': 'No delivery record',
        'delivery.caveat': 'Delivered to the session; not proof that the AI finished the turn',
        'dream.note': 'From rhythm.json; this may be AI-generated content, not a statement by the user.',
        'mood.note': 'A state record from rhythm.json.',
        'sleep.window': 'Routine',
        'today.plan': 'Today’s small plan',
        'dates.count': '{count} total',
        'dates.upcoming': 'Next: ',
        'dates.noneUpcoming': 'No upcoming date',
        'source.none': 'No data source located',
        'source.readOnly': 'Read only',
        'source.lastRead': 'Last read',
        'source.workspace': 'DSH default workspace',
        'source.checkoutParent': 'Workspace containing this checkout',
        'source.environment': 'Set by environment',
        'scope.title': 'What this phase does',
        'scope.one': 'Reads the real rhythm.json and shows it in read-only status cards',
        'scope.two': 'Distinguishes unconfigured, missing, malformed, invalid, incompatible, and unreadable state',
        'scope.three': 'Queries tasks that match Soulheart protocol signatures without changing host tasks',
        'limits.title': 'Still not connected',
        'limits.one': 'State editing, module toggles, and automatic task renewal',
        'limits.two': 'Memory, diary, and reminder features',
        'limits.three': 'Phase 0 scope and reliability decisions',
        'footnote': 'Read-only state service · no rhythm.json writes · heartbeat queries do not change tasks',
        'lastLoaded': 'Read at',
        'modules.title': 'A–H modules',
        'modules.subtitle': 'These are module definitions and implementation states; they do not imply a module is enabled or available.',
        'modules.connected': 'Module enablement: rhythm.json does not contain this information',
        'module.status': 'Documented · not connected',
        'module.memory': 'Requires optional dsh-memory-engine; this prototype does not read it',
        'modules.limit': 'Module toggles and A–H behavior are outside this phase.',
        'request.error': 'State read failed',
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
.soulheart-notice{margin:24px 0 0;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap}
.soulheart-notice-dot{flex:none;width:9px;height:9px;margin-top:6px;border-radius:50%;background:var(--dsw-alias-state-warn-primary)}
.soulheart-notice-dot.soulheart-tone-ok{background:var(--dsw-alias-state-success-primary)}
.soulheart-notice-dot.soulheart-tone-error{background:var(--dsw-alias-state-error-primary)}
.soulheart-notice-dot.soulheart-tone-loading{background:var(--dsw-alias-brand-primary)}
.soulheart-notice-main{flex:1;min-width:220px}
.soulheart-notice-title{font-weight:650;font-size:13px;line-height:1.5}
.soulheart-notice-body{margin-top:2px;font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);white-space:pre-wrap}
.soulheart-refresh{appearance:none;margin-left:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1.4;font-weight:600;padding:6px 12px;cursor:pointer;white-space:nowrap}
.soulheart-refresh:disabled{opacity:.55;cursor:default}
.soulheart-refresh:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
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
.soulheart-card-value.soulheart-card-value-text{font-size:14px;line-height:1.55;font-weight:500;letter-spacing:0;white-space:pre-wrap;overflow-wrap:anywhere}
.soulheart-card-help{margin:5px 0 0;font-size:12px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.soulheart-two-col{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr));gap:12px;margin-top:18px}
.soulheart-list-card{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:16px 18px}
.soulheart-list-title{margin:0 0 8px;font-size:13px;font-weight:650}
.soulheart-list{margin:0;padding:0;list-style:none}
.soulheart-list li{position:relative;padding:4px 0 4px 15px;font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.soulheart-list li::before{content:"";position:absolute;left:1px;top:12px;width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-label-secondary);opacity:.7}
.soulheart-footnote{margin:24px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.soulheart-task-panel{margin-top:18px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:16px 18px}
.soulheart-task-panel .soulheart-section-title{font-size:16px}
.soulheart-task-row{padding:12px 0;border-top:1px solid var(--dsw-alias-border-l1);display:flex;flex-direction:column;gap:5px}
.soulheart-task-row:first-of-type{border-top:0}
.soulheart-task-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.soulheart-task-name{font-size:13.5px;line-height:1.4;font-weight:650;overflow-wrap:anywhere}
.soulheart-task-meta{display:flex;flex-wrap:wrap;gap:4px 18px;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.soulheart-task-owner{font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.soulheart-task-caveat{margin:8px 0 0;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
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
@media (max-width:640px){.soulheart-wrap{padding:22px 16px 40px}.soulheart-title{font-size:26px}.soulheart-header{gap:12px}.soulheart-mark{width:42px;height:42px;border-radius:13px}.soulheart-notice{padding:12px 13px}.soulheart-card{min-height:108px;padding:14px}.soulheart-module{min-height:0}.soulheart-card-value{font-size:19px}.soulheart-refresh{margin-left:0}}
`;

    const HEART_PATH = 'M32 55C15 43 7 33 7 22C7 13 14 7 22 7C27 7 30 10 32 14C34 10 37 7 42 7C50 7 57 13 57 22C57 33 49 43 32 55Z';

    function Mark({ size = 26 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 64 64', 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: HEART_PATH, fill: 'none', stroke: 'currentColor', strokeWidth: 4.5, strokeLinejoin: 'round' }));
    }

    function SidebarIcon({ size = 16, active = false }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 64 64', 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: HEART_PATH, fill: active ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: active ? 0 : 4.5, strokeLinejoin: 'round' }));
    }

    function useActiveLocale(ctx) {
      return React.useSyncExternalStore(
        (listener) => ctx.locale.subscribe(listener),
        () => ctx.locale.getSnapshot(),
      ).active;
    }

    function formatDateTime(value, lang) {
      if (typeof value !== 'string') return '';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return value;
      return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(date).replaceAll('/', '-');
    }

    function taskStatusText(t, status) {
      const key = status === 'active' ? 'heartbeat.status.active'
        : status === 'paused' ? 'heartbeat.status.paused'
          : status === 'ended' ? 'heartbeat.status.ended'
            : 'heartbeat.status.unknown';
      return t(key);
    }

    function primaryTask(tasks) {
      return tasks.find((task) => task.status === 'active') || tasks[0] || null;
    }

    function readStatusLabel(t, status) {
      switch (status) {
        case 'ok': return t('value.readOk');
        case 'unconfigured': return t('value.unconfigured');
        case 'missing': return t('value.missing');
        case 'invalid-json': return t('value.invalidJson');
        case 'invalid-shape': return t('value.invalidShape');
        case 'incompatible-version': return t('value.incompatible');
        case 'unreadable': return t('value.unreadable');
        default: return t('value.unavailable');
      }
    }

    function deriveNotice(t, data, loading, error) {
      if (loading) return { tone: 'loading', title: t('notice.loadingTitle'), body: t('notice.loadingBody') };
      if (error || !data) return { tone: 'error', title: t('notice.rpcTitle'), body: t('notice.rpcBody') };
      const state = data.state;
      switch (state?.status) {
        case 'ok':
          return { tone: 'ok', title: t('notice.okTitle'), body: t('notice.okBody') };
        case 'unconfigured':
          return { tone: 'warn', title: t('notice.unconfiguredTitle'), body: t('notice.unconfiguredBody') };
        case 'missing':
          return { tone: 'warn', title: t('notice.missingTitle'), body: t('notice.missingBody') };
        case 'invalid-json':
          return { tone: 'error', title: t('notice.invalidJsonTitle'), body: t('notice.invalidJsonBody') };
        case 'invalid-shape': {
          const paths = (state.issues || []).slice(0, 3).map((entry) => entry.path).join(', ');
          return {
            tone: 'error',
            title: t('notice.invalidShapeTitle'),
            body: t('notice.invalidShapeBody') + (paths ? '\n' + t('notice.issuePath') + paths : ''),
          };
        }
        case 'incompatible-version':
          return { tone: 'error', title: t('notice.incompatibleTitle'), body: t('notice.incompatibleBody') };
        case 'unreadable':
          return { tone: 'error', title: t('notice.unreadableTitle'), body: t('notice.unreadableBody') };
        default:
          return { tone: 'error', title: t('notice.rpcTitle'), body: t('notice.rpcBody') };
      }
    }

    function Notice({ t, notice, loading, onRefresh }) {
      return h('div', { className: 'soulheart-notice', role: 'status' },
        h('span', { className: `soulheart-notice-dot soulheart-tone-${notice.tone}`, 'aria-hidden': true }),
        h('div', { className: 'soulheart-notice-main' },
          h('div', { className: 'soulheart-notice-title' }, notice.title),
          h('div', { className: 'soulheart-notice-body' }, notice.body)),
        h('button', {
          type: 'button', className: 'soulheart-refresh', onClick: onRefresh, disabled: loading,
          'aria-label': t('refresh'),
        }, t(loading ? 'refreshing' : 'refresh')));
    }

    function Card({ label, value, help, text = false }) {
      const lines = (Array.isArray(help) ? help : [help]).filter(Boolean);
      return h('div', { className: 'soulheart-card' },
        h('div', { className: 'soulheart-card-label' }, label),
        h('div', { className: text ? 'soulheart-card-value soulheart-card-value-text' : 'soulheart-card-value' }, value),
        ...lines.map((line, index) => h('div', { key: index, className: 'soulheart-card-help' }, line)));
    }

    function buildOverviewCards(t, lang, data, loading, error) {
      const state = data?.state;
      const stateOk = state?.status === 'ok';
      const value = stateOk ? state.data : null;
      const heartbeat = data?.heartbeat;
      const tasks = heartbeat?.tasks || [];
      const task = primaryTask(tasks);
      const loadingValue = t('value.loading');
      const disconnected = t('value.disconnected');
      const noRead = t('value.notRead');
      const unavailable = loading ? loadingValue : error ? disconnected : noRead;
      const stateHelp = state?.source?.displayPath || t('source.none');

      let sourceValue;
      if (loading) sourceValue = loadingValue;
      else if (error) sourceValue = disconnected;
      else if (state?.status === 'ok') sourceValue = t('value.connected');
      else if (state?.status === 'unconfigured') sourceValue = t('value.unconfigured');
      else sourceValue = disconnected;

      let sourceHelp;
      if (state?.source?.displayPath) {
        const basis = state.source.basis === 'environment' ? t('source.environment')
          : state.source.basis === 'checkout-parent' ? t('source.checkoutParent')
            : t('source.workspace');
        sourceHelp = `${state.source.displayPath} · ${basis}`;
      } else sourceHelp = t('source.none');

      let heartbeatValue;
      if (loading) heartbeatValue = loadingValue;
      else if (error) heartbeatValue = disconnected;
      else if (heartbeat?.status === 'ok' && task) heartbeatValue = taskStatusText(t, task.status);
      else if (heartbeat?.status === 'unavailable') heartbeatValue = t('value.unavailable');
      else if (heartbeat?.status === 'error') heartbeatValue = t('value.unreadable');
      else heartbeatValue = t('value.noMatch');

      let heartbeatHelp;
      if (heartbeat?.status === 'ok' && task) heartbeatHelp = [task.title, t('heartbeat.matchShort')];
      else if (heartbeat?.status === 'unavailable') heartbeatHelp = t('heartbeat.unavailable');
      else if (heartbeat?.status === 'error') heartbeatHelp = t('heartbeat.error');
      else if (heartbeat?.status === 'unverified') heartbeatHelp = t('heartbeat.unverified');

      let deliveryValue = loading ? loadingValue : error ? disconnected : t('value.noRecord');
      let deliveryHelp;
      if (heartbeat?.status === 'ok' && task?.lastDelivery) {
        deliveryValue = formatDateTime(task.lastDelivery.deliveredAt || task.lastDelivery.scheduledAt, lang);
        deliveryHelp = t('delivery.caveat');
      } else if (heartbeat?.status === 'unavailable') {
        deliveryValue = t('value.unavailable');
      } else if (heartbeat?.status === 'error') {
        deliveryValue = t('value.unreadable');
      }

      let todayValue = unavailable;
      let todayHelp;
      if (value) {
        todayValue = value.date;
        todayHelp = [`${t('sleep.window')} ${value.sleep_at} – ${value.wake_at}`];
        if (value.today_plan) todayHelp.push(`${t('today.plan')} ${value.today_plan}`);
      }

      let dreamValue = unavailable;
      let moodValue = unavailable;
      if (value) {
        dreamValue = value.dream || t('value.noRecord');
        moodValue = value.mood || t('value.noRecord');
      }

      let datesValue = unavailable;
      let datesHelp;
      if (value) {
        const dates = Array.isArray(value.dates) ? value.dates : [];
        if (dates.length === 0) {
          datesValue = t('value.noRecord');
          datesHelp = t('dates.noneUpcoming');
        } else {
          const today = new Date();
          const todayText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
          const upcoming = dates.filter((entry) => entry.date >= todayText).sort((a, b) => a.date.localeCompare(b.date))[0];
          datesValue = t('dates.count', { count: dates.length });
          datesHelp = upcoming ? `${t('dates.upcoming')}${upcoming.name} · ${upcoming.date}` : t('dates.noneUpcoming');
        }
      }

      let readHelp;
      if (stateOk) readHelp = `${t('source.readOnly')} · ${t('source.lastRead')} ${formatDateTime(data.fetchedAt, lang)}`;
      else readHelp = stateHelp;

      return [
        { label: t('card.source'), value: sourceValue, help: sourceHelp },
        { label: t('card.rhythm'), value: loading ? loadingValue : error ? disconnected : readStatusLabel(t, state?.status), help: readHelp },
        { label: t('card.today'), value: todayValue, help: todayHelp },
        { label: t('card.heartbeat'), value: heartbeatValue, help: heartbeatHelp },
        { label: t('card.delivery'), value: deliveryValue, help: deliveryHelp },
        { label: t('card.dream'), value: dreamValue, help: value ? t('dream.note') : null, text: Boolean(value && value.dream) },
        { label: t('card.mood'), value: moodValue, help: value ? t('mood.note') : null, text: Boolean(value && value.mood) },
        { label: t('card.dates'), value: datesValue, help: datesHelp },
        { label: t('card.modules'), value: t('value.unavailable'), help: t('modules.connected') },
      ];
    }

    function HeartbeatDetails({ t, lang, data, loading, error }) {
      if (loading || error) return null;
      const heartbeat = data?.heartbeat;
      if (heartbeat?.status !== 'ok' || heartbeat.tasks.length === 0) return null;

      return h('section', { className: 'soulheart-task-panel', 'aria-label': t('heartbeat.matchTitle') },
        h('h3', { className: 'soulheart-section-title' }, t('heartbeat.matchTitle')),
        h('p', { className: 'soulheart-section-sub' }, t('heartbeat.panelSubtitle')),
        ...heartbeat.tasks.map((task) => {
          const nextText = task.status === 'active' && (task.scheduledAtLocal || task.scheduledAt)
            ? formatDateTime(task.scheduledAtLocal || task.scheduledAt, lang)
            : t('heartbeat.none');
          const deliveryText = task.lastDelivery
            ? formatDateTime(task.lastDelivery.deliveredAt || task.lastDelivery.scheduledAt, lang)
            : t('delivery.none');
          return h('div', { className: 'soulheart-task-row', key: task.id },
            h('div', { className: 'soulheart-task-head' },
              h('span', { className: 'soulheart-task-name' }, task.title || task.id),
              h('span', { className: 'soulheart-pill' }, taskStatusText(t, task.status))),
            h('div', { className: 'soulheart-task-meta' },
              h('span', null, `${t('heartbeat.next')}: ${nextText}`),
              h('span', null, `${t('heartbeat.lastDelivery')}: ${deliveryText}`)),
            h('div', { className: 'soulheart-task-owner' }, t('heartbeat.ownership')));
        }),
        h('p', { className: 'soulheart-task-caveat' }, t('heartbeat.deliveryCaveat')));
    }

    function Overview({ t, lang, data, loading, error, onRefresh }) {
      const cards = buildOverviewCards(t, lang, data, loading, error);
      const notice = deriveNotice(t, data, loading, error);
      return h('div', { role: 'tabpanel', id: 'soulheart-tab-overview', 'aria-labelledby': 'soulheart-tab-button-overview' },
        h(Notice, { t, notice, loading, onRefresh }),
        h('div', { className: 'soulheart-section-head', style: { marginTop: '24px' } },
          h('h2', { className: 'soulheart-section-title' }, t('overview.title')),
          h('p', { className: 'soulheart-section-sub' }, t('overview.subtitle'))),
        h('div', { className: 'soulheart-grid' }, cards.map((card) => h(Card, { key: card.label, ...card }))),
        h(HeartbeatDetails, { t, lang, data, loading, error }),
        h('div', { className: 'soulheart-two-col' },
          h('div', { className: 'soulheart-list-card' },
            h('h3', { className: 'soulheart-list-title' }, t('scope.title')),
            h('ul', { className: 'soulheart-list' },
              h('li', null, t('scope.one')),
              h('li', null, t('scope.two')),
              h('li', null, t('scope.three')))),
          h('div', { className: 'soulheart-list-card' },
            h('h3', { className: 'soulheart-list-title' }, t('limits.title')),
            h('ul', { className: 'soulheart-list' },
              h('li', null, t('limits.one')),
              h('li', null, t('limits.two')),
              h('li', null, t('limits.three'))))),
        h('p', { className: 'soulheart-footnote' },
          t('footnote') + (data?.fetchedAt ? ` · ${t('lastLoaded')} ${formatDateTime(data.fetchedAt, lang)}` : '')));
    }

    function Modules({ t, lang }) {
      const moduleLanguage = lang === 'zh' ? 'zh' : 'en';
      return h('div', { role: 'tabpanel', id: 'soulheart-tab-modules', 'aria-labelledby': 'soulheart-tab-button-modules' },
        h('div', { className: 'soulheart-section-head' },
          h('h2', { className: 'soulheart-section-title' }, t('modules.title')),
          h('p', { className: 'soulheart-section-sub' }, t('modules.subtitle'))),
        h('div', { className: 'soulheart-module-note' }, t('modules.connected')),
        h('div', { className: 'soulheart-module-grid' },
          MODULES.map((module) => h('article', { key: module.id, className: 'soulheart-module' },
            h('div', { className: 'soulheart-module-head' },
              h('span', { className: 'soulheart-letter', 'aria-hidden': true }, module.id),
              h('div', { className: 'soulheart-module-name' }, module.name[moduleLanguage])),
            h('p', { className: 'soulheart-module-copy' }, module.summary[moduleLanguage]),
            h('div', { className: 'soulheart-module-foot' },
              h('span', { className: 'soulheart-pill' }, t('module.status')),
              module.requiresMemory ? h('span', { className: 'soulheart-memory-note' }, t('module.memory')) : null)))),
        h('p', { className: 'soulheart-module-limit' }, t('modules.limit')));
    }

    function Dashboard({ t, lang, data, loading, error, onRefresh }) {
      const [tab, setTab] = React.useState('overview');
      const isOverview = tab === 'overview';
      return h('div', { className: 'soulheart-panel', 'aria-label': t('panel.aria') },
        h('style', null, STYLE),
        h('div', { className: 'soulheart-wrap' },
          h('header', { className: 'soulheart-header' },
            h('div', { className: 'soulheart-mark' }, h(Mark, { size: 27 })),
            h('div', { className: 'soulheart-header-main' },
              h('div', { className: 'soulheart-kicker' }, t('header.kicker')),
              h('h1', { className: 'soulheart-title' }, t('header.title')),
              h('p', { className: 'soulheart-lead' }, t('header.lead'))),
            h('span', { className: 'soulheart-badge' }, t('header.badge') + ' · ' + VERSION)),
          h('div', { className: 'soulheart-tabs', role: 'tablist', 'aria-label': t('tabs.aria') },
            h('button', {
              type: 'button', id: 'soulheart-tab-button-overview', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isOverview, 'aria-controls': 'soulheart-tab-overview',
              onClick: () => setTab('overview'),
            }, t('tab.overview')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-modules', role: 'tab', className: 'soulheart-tab',
              'aria-selected': !isOverview, 'aria-controls': 'soulheart-tab-modules',
              onClick: () => setTab('modules'),
            }, t('tab.modules'))),
          isOverview
            ? h(Overview, { t, lang, data, loading, error, onRefresh })
            : h(Modules, { t, lang })));
    }

    const plugin = {
      name: 'soulheart-prototype-client',
      inject: ['slots', 'locale', 'connection'],

      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARY), 'soulheart.locale');
        const t = ctx.locale.bind(NS);

        function SoulheartPanel() {
          const active = useActiveLocale(ctx);
          const lang = typeof active === 'string' && active.toLowerCase().startsWith('zh') ? 'zh' : 'en';
          const [reload, setReload] = React.useState(0);
          const [data, setData] = React.useState(null);
          const [loading, setLoading] = React.useState(true);
          const [error, setError] = React.useState(null);

          React.useEffect(() => {
            let alive = true;
            const controller = new AbortController();
            setLoading(true);
            setError(null);
            (async () => {
              try {
                if (!ctx.connection?.rpc?.call) throw new Error('Host connection is unavailable.');
                const result = await ctx.connection.rpc.call('/api', 'soulheart', {
                  method: 'snapshot', payload: {},
                }, controller.signal);
                if (!result?.ok) throw new Error(result?.error?.message || 'Soulheart state request failed.');
                if (!alive) return;
                setData(result.value);
                setLoading(false);
              } catch (err) {
                if (!alive) return;
                setData(null);
                setError(err instanceof Error ? err.message : String(err));
                setLoading(false);
              }
            })();
            return () => { alive = false; controller.abort(); };
          }, [reload]);

          const refresh = () => {
            if (!loading) setReload((value) => value + 1);
          };

          return h(Dashboard, { t, lang, data, loading, error, onRefresh: refresh });
        }

        ctx.effect(
          () => ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'soulheart' }, SoulheartPanel)),
          'soulheart.main',
        );
        ctx.effect(
          () => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist', id: 'soulheart', order: 20, label: () => t('nav'),
          }, SidebarIcon)),
          'soulheart.sidebar',
        );
      },
    };

    return plugin;
  },
});
