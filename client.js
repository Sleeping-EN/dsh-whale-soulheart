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
      "zh": "独立作息配置与默认关闭的内部心跳：预览、确认保存、撤销；心跳需单独授权并绑定会话。4.10仅向自主生活协调层提供一个有界内部机会，不另建调度器。 4.11.0 的个体连续性不恢复心跳授权，也不新增调度器。",
      "en": "Independent routine configuration and an off-by-default internal heartbeat: preview, confirm, undo; heartbeat needs separate authorization bound to a session. The 4.10 release offers one bounded internal opportunity to the autonomous-life coordinator and adds no scheduler. The 4.11.0 individual-continuity feature does not restore heartbeat authorization or add a scheduler."
    },
    "state": "documented",
    "capabilityStage": "implemented",
    "requiresMemory": false,
    "fields": [
      "date",
      "sleep_at",
      "wake_at",
      "last_speak"
    ],
    "dependencies": [],
    "permissions": {
      "readFields": [
        "date",
        "sleep_at",
        "wake_at",
        "last_speak"
      ],
      "writeFields": [],
      "hostCapabilities": []
    }
  },
  {
    "id": "B",
    "slug": "dreams",
    "name": {
      "zh": "梦与睡眠",
      "en": "Dreams & sleep"
    },
    "summary": {
      "zh": "4.13.0 正式版新增本地手动睡眠与梦：可关闭新睡眠记录、入睡/醒来、纠正、重启待确认，独立保存梦境并保留来源/时间/想象标记，可复制已有 life 模拟梦与准备本地分享草稿；“今晚不记梦”可阻止自动 life 模拟梦。旧 dream/sleep_quality 只读保留；不自动写 H/I/C，不新增调度器或模型调用。",
      "en": "The 4.13.0 release adds local manual sleep and dreams: optional sleep tracking, start/wake/correct, restart confirmation, independently saved dreams with source/time/imagination labels, explicit copies of existing life simulated dreams and a local-only share draft; “no dream tonight” suppresses automatic life simulated-dream generation. Legacy dream/sleep_quality stay read-only; no automatic H/I/C writes, scheduler or model call."
    },
    "state": "documented",
    "capabilityStage": "partial",
    "requiresMemory": false,
    "fields": [
      "dream",
      "sleep_quality"
    ],
    "dependencies": [],
    "permissions": {
      "readFields": [
        "dream",
        "sleep_quality"
      ],
      "writeFields": [],
      "hostCapabilities": []
    }
  },
  {
    "id": "C",
    "slug": "mood",
    "name": {
      "zh": "心情",
      "en": "Mood"
    },
    "summary": {
      "zh": "双主体基础心情：用户自述与 Agent 自身模拟状态各有独立账本，支持历史、更正、解释、开关与重置；深度联动尚未接入。4.10的自主生活在单独许可下只读 Agent 自身能量来调整活动并记录原因，不读用户自述当鱼的心情，不自动改作息。 4.11.0 仅可按用户选择引用双主体状态，不默认复制或推断。",
      "en": "Dual-subject basic mood: user self-reports and the Agent's own simulated state use separate ledgers, with history, correction, explanation, enable switch and reset; deep linkage is not connected yet. Under separate consent the 4.10 life coordinator may read only the Agent state energy to adjust an activity and record why; it never uses the user self-report as the Agent mood or edits the routine. The 4.11.0 release may reference dual-subject state only when the user selects it; no copy or inference is automatic."
    },
    "state": "documented",
    "capabilityStage": "implemented",
    "requiresMemory": false,
    "fields": [
      "mood"
    ],
    "dependencies": [],
    "permissions": {
      "readFields": [
        "mood"
      ],
      "writeFields": [],
      "hostCapabilities": []
    }
  },
  {
    "id": "D",
    "slug": "small-days",
    "name": {
      "zh": "小日子",
      "en": "Small days"
    },
    "summary": {
      "zh": "4.13.0 正式版新增独立的小日子与计划账本：用户/Agent/共同主体、休息/留白等类型、稳定的跨日/跨周 ID、暂停/恢复/改期/取消、进度与中断原因、可编辑兴趣标签及暂停、尝试/实际结果/模拟/人工确认分离、Agent 待确认提案。旧 today_plan/pending/next_question 只读保留；创建计划不授予执行权、不创建调度或自动学习。",
      "en": "The 4.13.0 release adds a separate small-days and plan ledger: user/Agent/joint ownership, rest/blank kinds, stable cross-day and cross-week IDs, pause/resume/reschedule/cancel, progress and interruption reasons, editable interest tags with pause, separate attempts/results/simulation/manual confirmation, and pending Agent proposals. Legacy today_plan/pending/next_question stay read-only; planning grants no execution, scheduling or automatic learning."
    },
    "state": "documented",
    "capabilityStage": "partial",
    "requiresMemory": false,
    "fields": [
      "today_plan",
      "next_question",
      "pending"
    ],
    "dependencies": [],
    "permissions": {
      "readFields": [
        "today_plan",
        "next_question",
        "pending"
      ],
      "writeFields": [],
      "hostCapabilities": []
    }
  },
  {
    "id": "E",
    "slug": "dates",
    "name": {
      "zh": "纪念日",
      "en": "Dates"
    },
    "summary": {
      "zh": "4.13.0 正式版新增独立的纪念日账本：解释主体、公历固定日/周年/满月/百日/自定义间隔、事件时区、隐藏/静默/暂停、忽略本次和本地草稿；可选提前/当天提醒仅通过 G 的独立 dates 来源与本地提醒中心，需显式开启且不外部发送。旧 dates 只读并保持主体未确认，不根据安装日期、模型版本或称呼推断起点。",
      "en": "The 4.13.0 release adds a separate dates ledger: explicit subjects, fixed-solar/yearly/monthly/hundred-day/custom-interval rules, event time zones, hide/silent/pause, ignore-this-occurrence and local drafts; optional advance/on-day reminders use only G’s separate dates source and local reminder centre, gated by explicit opt-in with no external delivery. Legacy dates stay read-only with no inferred owner; start dates are never derived from install date, model version or a pronoun."
    },
    "state": "documented",
    "capabilityStage": "partial",
    "requiresMemory": false,
    "fields": [
      "dates"
    ],
    "dependencies": [],
    "permissions": {
      "readFields": [
        "dates"
      ],
      "writeFields": [],
      "hostCapabilities": []
    }
  },
  {
    "id": "F",
    "slug": "diary",
    "name": {
      "zh": "日记",
      "en": "Diary"
    },
    "summary": {
      "zh": "本地 F 日记：预览确认的新增、修订、追加理解、查询、删除、导出与受众隔离；手动入口离线可用，模型与自主入口默认关闭且需单独授权。4.10新增自主生活日记草稿：先保存在草稿区，用户确认后才经 F 落账，不增加第二份回顾预约。 4.11.0 仅可按用户选择引用日记，不默认复制；适配回滚不删除迁移后新增的日记。",
      "en": "Local F diary: previewed/confirmed add, revise, append understanding, query, delete, export and audience isolation; the manual path works offline, while model and autonomous entry points are off by default and separately authorized. The 4.10 release adds life diary drafts: kept as a draft first and written through F only after owner confirmation, with no second review appointment. The 4.11.0 release may reference diary entries only when the user selects them; nothing is copied by default and adaptation rollback never deletes diaries added after the migration."
    },
    "state": "documented",
    "capabilityStage": "implemented",
    "requiresMemory": true,
    "fields": [
      "diary_last"
    ],
    "dependencies": [],
    "permissions": {
      "readFields": [
        "diary_last"
      ],
      "writeFields": [],
      "hostCapabilities": []
    }
  },
  {
    "id": "G",
    "slug": "style",
    "name": {
      "zh": "主动沟通",
      "en": "Proactive communication"
    },
    "summary": {
      "zh": "第一阶段本地提醒（默认关闭）：只读取用户已确认的 F 定时回顾元数据并在插件内提醒中心显示；支持用户授权、静默、日周上限、最短间隔、延后/丢弃与去重，提供合成候选的本地决策接口；仅打开/刷新可见，无外部送达、后台唤醒或生产模型调用。4.10接收带来源的 J 学习分享候选，仍走同一本地提醒中心与静默/频率/去重规则；来源撤回可撤下候选。 4.11.0 迁移不恢复主动沟通授权、频率规则或队列。",
      "en": "Phase 1 local reminders (off by default): reads only metadata of confirmed F timed reviews for the in-plugin reminder centre; supports explicit authorization, quiet modes, daily/weekly caps, minimum interval, delay/drop and dedupe, plus a local synthetic-candidate decision interface. Visible only on open/refresh; no external delivery, background wake or production model call. The 4.10 release accepts sourced J-learning share candidates through the same local reminder centre and quiet/pacing/dedupe rules; revoked sources can withdraw them. 4.11.0 migration never restores proactive-communication authorization, frequency rules or queues."
    },
    "state": "documented",
    "capabilityStage": "partial",
    "requiresMemory": false,
    "fields": [],
    "dependencies": [],
    "permissions": {
      "readFields": [],
      "writeFields": [],
      "hostCapabilities": []
    }
  },
  {
    "id": "H",
    "slug": "memory",
    "name": {
      "zh": "记忆管理与长期理解",
      "en": "Memory management & long-term understanding"
    },
    "summary": {
      "zh": "4.8.0 H 第一阶段（部分实现）：原生 H 离线管理、显式查询、独立授权、受控加强与用户选定旧副本导入；自动注入、模型调用与主动投递默认关闭，实时同步与完整知识库未接入。4.10只允许在单独许可下读取摘要作为选择上下文，不复制正文、不自动写入或删除。 4.11.0 允许用户在明确授权下选择已确认记忆作为个体档案样本，并沿用工作区、主体、受众、历史、墓碑与恢复约束；不迁移 H 授权，旧快照不复活删除或撤权内容。",
      "en": "4.8.0 H phase 1 (partial): native H offline management, explicit query, separate authorization, controlled reinforcement and user-selected legacy copy import; automatic injection, model calls and proactive delivery are off by default, and live sync and a complete knowledge base are not connected. The 4.10 release may read a summary as optional selection context only under separate consent; no body copy and no automatic write/delete. The 4.11.0 release lets the user select confirmed memories as individual-archive samples under explicit authorization, preserving workspace, subject, audience, history, tombstone and recovery constraints; H grants are never migrated and old snapshots never resurrect deleted or revoked content."
    },
    "state": "documented",
    "capabilityStage": "partial",
    "requiresMemory": true,
    "fields": [],
    "dependencies": [],
    "permissions": {
      "readFields": [],
      "writeFields": [],
      "hostCapabilities": []
    }
  },
  {
    "id": "I",
    "slug": "persona",
    "name": {
      "zh": "人设与表达",
      "en": "Persona & expression"
    },
    "summary": {
      "zh": "用户选择并授权的人设来源、确认过的表达偏好与锁定段落；可预览、确认、回滚和脱敏导出，并通过 Host systemPrompt 挂接运行提示。4.10只允许在单独许可下读取摘要作为选择上下文，不自动修改人设。 4.11.0 新增个体连续性第一阶段：逐项选样、证据关联的成长候选、版本记录、快照应用与逐项回滚；应用前重核冲突、锁定和授权，不自动改写 I。",
      "en": "User-authorized persona sources, confirmed expression preferences and locked sections; preview, confirm, rollback and redacted export, with runtime prompt attachment through the Host systemPrompt. The 4.10 release may read a summary as optional selection context only under separate consent; it never edits persona automatically. The 4.11.0 release adds individual continuity phase 1: item-selected sampling, evidence-linked growth candidates, version records, snapshot apply and itemised rollback; conflicts, locks and consent are rechecked before apply, and I is never rewritten automatically."
    },
    "state": "documented",
    "capabilityStage": "implemented",
    "requiresMemory": false,
    "fields": [],
    "dependencies": [],
    "permissions": {
      "readFields": [],
      "writeFields": [],
      "hostCapabilities": []
    }
  },
  {
    "id": "J",
    "slug": "knowledge",
    "name": {
      "zh": "知识、按需核实与自主学习",
      "en": "Knowledge, on-demand verification & self-directed learning"
    },
    "summary": {
      "zh": "4.9.0 J 第一阶段（部分实现）：独立本地知识库，受控资料导入/检索/原文/核实、来源版本与授权域、证据化学习方向/笔记与撤回；默认不自动注入、不联网、不调用付费模型。4.10由 A 的真实机会驱动一个已确认方向的本地学习并产出来源笔记；仍不自动注入、不联网、不调用付费模型。 4.11.0 仅可按用户选择引用学习笔记，不默认复制，也不自动启动学习。",
      "en": "4.9.0 J phase 1 (partial): independent local knowledge store with controlled import, search, source text and verification, versioned sources and authorized domains, evidence-based learning directions/notes and retraction; no automatic injection, network or paid model calls by default. The 4.10 release uses a real A opportunity for local learning in one confirmed direction and produces sourced notes; still no automatic injection, network or paid model calls. The 4.11.0 release may reference learning notes only when the user selects them; nothing is copied by default and no learning starts automatically."
    },
    "state": "documented",
    "capabilityStage": "partial",
    "requiresMemory": false,
    "fields": [],
    "dependencies": [],
    "permissions": {
      "readFields": [],
      "writeFields": [],
      "hostCapabilities": []
    }
  }
];
const VERSION = "4.13.0";
const RELEASE_STAGE = "released";

    const SOULHEART_RPC_TIMEOUT_MS = 5000;
    function newSoulheartHostError(lang) {
      const error = new Error(lang === 'zh'
        ? '本地 Soulheart Host 不可达或连接已断开（请求失败或超时）。本次操作未确认成功；请确认本地 DSH Host 仍在运行，然后刷新或重试。'
        : 'The local Soulheart Host is unreachable or the connection was lost (request failed or timed out). This action is not confirmed successful; confirm the local DSH Host is running, then refresh and retry.');
      error.code = 'host-unreachable';
      return error;
    }
    function isSoulheartHostTransportError(error) {
      const message = String(error?.message ?? error ?? '');
      return error?.code === 'host-unreachable' || error?.code === 'rpc-timeout' || error?.name === 'AbortError'
        || /Failed to fetch|NetworkError|Network request failed|Load failed|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|network error|connection (closed|lost)|socket (closed|hang|timeout)/i.test(message);
    }

    const DICTIONARY = {
      zh: {
        nav: 'Soulheart',
        'panel.aria': 'Soulheart 状态与数据源面板',
        'header.kicker': 'DSH 原生插件 · 4.13 系列',
        'header.title': 'Soulheart',
        'header.lead': '双主体心情、按需卡片、待确认的人设与本地状态。',
    'header.badge': '正式版',
    'header.badgeCandidate': '候选版',
        'notice.loadingTitle': '正在读取状态…',
        'notice.loadingBody': '正在通过 Soulheart Host 服务读取 rhythm.json 与心跳任务。',
        'notice.okTitle': '已读取真实状态',
        'notice.okBody': '内容来自已定位的 rhythm.json。常规查看不写入；初始化（“开始”或“数据源”页）、导入、迁移与恢复只在经你确认后发生。梦境等由 AI 生成的内容不代表你的陈述。',
        'notice.unconfiguredTitle': '尚未配置数据源',
        'notice.unconfiguredBody': '未找到可读取的 rhythm.json 路径。插件不会自动创建；你可以在“开始”页预览安全默认值并确认创建。',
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
        'tab.source': '数据源',
        'tab.modules': '模块',
        'overview.title': '总览',
        'overview.subtitle': '来自 Host 状态快照；模块的实现、启用、授权、运行状态分开展示，读不到时不推断为未启用；写入只发生在经确认的操作中。',
        'card.source': '数据源连接',
        'card.rhythm': 'rhythm.json 读取状态',
        'card.today': '今日状态',
        'card.routine': 'A 作息摘要',
        'card.moodSummary': 'C 双主体心情摘要',
        'card.persona': 'I 人设状态',
        'card.heartbeat': '心跳任务',
        'card.heartbeatDetails': '心跳任务明细',
        'card.delivery': '最近投递',
        'card.dream': '梦境状态',
        'card.mood': '旧版心情原值（主体未确认）',
        'card.dates': '纪念日概览',
        'card.modules': '模块实现阶段',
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
        'heartbeat.stateEmpty': '无任务',
        'heartbeat.stateUnknown': '未确认',
        'heartbeat.emptyHelp': '当前没有心跳任务记录。',
        'heartbeat.invalidSkipped': '已忽略 {count} 条无效任务记录。',
        'heartbeat.detailsEmpty': '当前没有可显示的心跳任务。',
        'heartbeat.deliveryCaveat': '“已投递”只表示消息进入会话收件箱，不代表 AI 已完成这一轮。本阶段不验证模型执行结果。',
        'delivery.none': '暂无投递记录',
        'delivery.caveat': '已投递到会话，不代表 AI 已完成这一轮',
        'dream.note': '来自 rhythm.json；可能是 AI 生成内容，不代表用户陈述。',
        'mood.note': '来自旧 rhythm.json；主体未确认，不参与新的 C 历史，也不会自动归给用户或 Agent。',
        'sleep.window': '作息',
        'today.plan': '今日小计划',
        'dates.count': '{count} 条',
        'dates.upcoming': '最近：',
        'dates.noneUpcoming': '暂无即将到来的纪念日',
        'source.none': '未定位到数据源',
        'source.readOnly': '状态快照',
        'source.lastRead': '最近读取',
        'source.workspace': 'DSH 默认工作区',
        'source.checkoutParent': '仓库所在工作区',
        'source.environment': '环境变量指定',
        'source.configured': '已保存的数据源',
        'source.title': '数据源与初始化',
        'source.subtitle': '选择已有 rhythm.json、导入或新建最小模板。所有写入都由你在这里明确确认；不会创建或修改任务。',
        'source.currentTitle': '当前数据源',
        'source.currentNone': '尚未选择数据源，也未自动发现文件。',
        'source.pathLabel': '文件绝对路径',
        'source.pathPlaceholder': '例如 C:\\Users\\...\\workspace\\rhythm.json',
        'source.useExisting': '使用已有文件',
        'source.clear': '清除已保存数据源',
        'source.savedHint': '已保存的来源优先于自动发现；设置保存在 Soulheart 自己的本地设置文件，不修改 rhythm.json。',
        'source.settingsInvalid': 'Soulheart 设置文件无效，已暂不采用其中的来源。请检查 DSH_HOME/soulheart/config.json。',
        'source.resetSettings': '重置 Soulheart 设置',
        'source.settingsReset': 'Soulheart 设置已重置；未改动 rhythm.json。',
        'source.newTitle': '新建或导入',
        'source.newHint': '新文件只在目标路径不存在时创建。已有文件不会被覆盖；要使用已有文件，请选择“使用已有文件”。',
        'source.createTemplate': '新建最小模板',
        'source.templateHint': '最小模板：日期取本机今天，作息暂填 23:00–07:00，last_speak 取当前时间。这些只是起点值，不是你的真实作息。',
        'source.importHint': '从本机选择 .json 文件（≤ 1 MB）；先校验，再写入上方的目标路径。',
        'source.importButton': '导入所选 JSON 文件',
        'source.importSelected': '已选择 {name}（{size} 字节）',
        'source.migrationTitle': '格式迁移',
        'source.migrationHint': '迁移只添加缺失的 schema_version:1，不改动其他字段。先预览，再确认；写入前会备份。',
        'source.previewMigration': '预览迁移',
        'source.applyMigration': '确认迁移',
        'source.migrationReady': '可迁移：将为旧文件添加 schema_version:1，并保留 {count} 个未知顶层字段。',
        'source.migrationNotNeeded': '已有 schema_version，无需迁移。',
        'source.migrationBlocked': '当前状态不能迁移（读取错误或数据版本不兼容）。',
        'source.migrationApplied': '迁移完成：已备份、写入并回读验证。',
        'source.backupsTitle': '备份与恢复',
        'source.backupsHint': '备份在写入前生成；恢复前会再次备份当前文件。恢复是明确的用户操作。',
        'source.loadBackups': '读取备份列表',
        'source.noBackups': '暂无备份。',
        'source.restore': '恢复此备份',
        'source.restored': '已恢复备份并回读验证。',
        'source.selected': '已保存此数据源。',
        'source.created': '已创建最小模板并设为数据源。请核对模板值。',
        'source.imported': '已导入并设为数据源。',
        'source.cleared': '已清除保存的数据源设置；现在按兼容自动发现。',
        'source.busy': '处理中…',
        'source.actionFailed': '操作未完成：{reason}',
        'error.confirmation-required': '这个操作需要明确确认。',
        'error.absolute-path-required': '请输入文件的绝对路径（以盘符或 / 开头）。',
        'error.file-not-found': '找不到这个文件。',
        'error.not-a-file': '该路径不是文件。',
        'error.unreadable': '无法读取该文件或目录。',
        'error.settings-write-failed': '无法保存 Soulheart 数据源设置。',
        'error.target-exists': '目标文件已存在，不会覆盖。请改用“使用已有文件”。',
        'error.invalid-json': '这不是合法 JSON。',
        'error.invalid-shape': '字段校验失败，请检查字段路径与问题代码。',
        'error.incompatible-version': 'schema_version 不是当前支持的版本。',
        'error.import-text-required': '还没有选择要导入的 JSON 文件。',
        'error.import-too-large': '导入文件超过 1 MB。',
        'error.revision-required': '请先刷新状态后再试。',
        'error.revision-conflict': '文件在页面读取后被其他程序修改；请刷新后再操作。',
        'error.nothing-to-migrate': '文件已经带 schema_version，无需迁移。',
        'error.migration-blocked': '当前文件不能迁移。',
        'error.invalid-state': '要写入的状态未通过 Schema 校验。',
        'error.verify-failed': '写入后回读校验失败。',
        'error.no-source': '还没有可用的数据源。',
        'error.invalid-backup-name': '备份名称无效。',
        'error.backup-not-found': '找不到这个备份。',
        'error.read-failed': '无法读取备份列表或文件。',
        'error.backup-failed': '无法在写入前创建备份。',
        'error.write-failed': '无法写入临时文件。',
        'error.rename-failed': '无法用新文件替换原文件；原文件保持不变。',
        'error.lock-timeout': '另一个 Soulheart 写入者正在操作该文件；等待超时，未改动任何文件。请稍后重试。',
        'error.lock-failed': '无法获取跨进程写入锁；未改动任何文件。',
        'error.settings-unreadable': 'Soulheart 设置文件无法读取。',
        'error.settings-invalid': 'Soulheart 设置文件格式无效。',
        'error.settings-update-failed': '无法更新 Soulheart 设置。',
        'error.generic': '操作没有完成。',
        'scope.title': '现在可以做什么',
        'scope.one': '查看真实作息、心跳、C 心情与 A–H 模块状态',
        'scope.two': '在预览与确认后保存作息、心情等设置，并保留可撤销的历史',
        'scope.three': '按 Host 确认的会话与工作区隔离访问；读不到时显示未知',
        'limits.title': '当前边界',
        'limits.one': 'A 内部心跳和 C 心情不会唤醒 Agent、调用模型或发送消息',
        'limits.two': '不接真实 H 记忆、F 日记正文或 G 主动消息',
        'limits.three': 'Agent 发起的写入需要 Host 逐次授权；工具不能自行确认',
        'footnote': '查看不写盘 · 写入需预览与确认并自动备份 · 读不到状态不推断为默认值',
        'lastLoaded': '读取于',
    'modules.title': 'A–I 模块',
    'modules.subtitle': '能力阶段来自统一 manifest；启用、授权、运行读取当前 Host 状态。读不到时显示未知，不推断为未启用。',
    'modules.connected': '实现、启用、授权、运行是四类独立信息，不互相代替；本页不会启用或授权任何模块。',
    'modules.overviewHelp': '详见 A–I 模块页；实现阶段、启用、授权与运行状态分开显示。',
    'modules.limit': '本页只读状态；不提供模块级启用、授权或权限修改。',
    'module.memory': '与长期记忆方向相关；当前实现与研究边界见模块说明。',
    'module.stageCounts': '已实现 {implemented} · 部分实现 {partial} · 规划 {planned} · 研究 {research}',
    'module.field.implementation': '实现状态',
    'module.field.enablement': '启用状态',
    'module.field.authorization': '授权状态',
    'module.field.runtime': '运行状态',
    'module.stage.planned': '规划',
    'module.stage.research': '研究',
    'module.stage.partial': '部分实现',
    'module.stage.implemented': '已实现',
    'module.stage.unknown': '未知',
    'module.enable.not-exposed': '未提供模块级开关',
    'module.enable.unknown': '未知（无法读取）',
    'module.enable.c-agent-enabled': 'Agent 自身动态：已启用',
    'module.enable.c-agent-disabled': 'Agent 自身动态：未启用（默认关闭）',
    'module.auth.unknown': '未知（无法读取）',
    'module.auth.active': '当前已授权',
    'module.auth.paused': '已授权（暂停）',
    'module.auth.revoked': '已撤销',
    'module.auth.none': '未授权（无授权记录）',
    'module.auth.per-action': '每次操作单独确认（无长期授权）',
    'module.auth.not-applicable': '不适用（无独立授权）',
    'module.run.unknown': '未知（无法读取）',
    'module.run.running': '运行中',
    'module.run.paused': '已暂停',
    'module.run.off': '关闭',
    'module.run.attention': '需要处理',
    'module.run.not-applicable': '不适用（无独立运行状态）',
    'module.run.local-ready': '本地账本可读',
    'module.run.empty': '尚未配置',
    'module.run.saved': '已保存，等待宿主挂接',
    'module.run.attached': '已挂接，尚未验证生效',
    'module.run.verified': '已验证生效',
        'tab.start': '开始',
        'tab.guide': '使用引导',
        'start.title': '开始使用 Soulheart',
        'start.subtitle': '检查当前环境与真实数据状态，再按清楚的下一步安全开始。',
        'start.documentModeTitle': '文档版（可选，无需安装本插件）',
        'start.documentModeHint': '插件版是本项目核心；文档版是可选使用形式，不承诺永久维护。把 docs/document-mode.md 的完整配置提示词交给现有的 DSH 助手：先说要什么，再看方案，确认后由它按宿主能力配置。',
        'start.documentModePromptLink': '打开完整配置提示词',
        'start.documentModeAcceptanceLink': '双模式能力差异与验收标准',
        'start.loading': '正在检查环境与数据状态…',
        'start.noReadiness': 'Host 尚未返回环境检查结果；请刷新后重试。',
        'start.overallLabel': '就绪状态',
        'start.overall.ready': '可以开始使用',
        'start.overall.needs-setup': '需要设置',
        'start.overall.needs-attention': '需要处理',
        'start.overall.blocked': '当前环境暂不可用',
        'start.nextLabel': '下一步',
        'start.next.view-overview': '打开“总览”查看你的真实状态。',
        'start.next.initialize-safe-default': '可以先预览安全默认状态，再确认创建并重新读取验证。',
        'start.next.choose-data-source': '到“数据源”页选择现有文件，或明确填写要创建的新文件路径。',
        'start.next.review-data-source': '数据或设置需要处理；请到“数据源”页查看说明，插件不会自行改写文件。',
        'start.next.review-settings': 'Soulheart 设置文件需要修复；请到“数据源”页查看后重试。',
        'start.next.upgrade-node': '请升级 Node.js 到 22 或更新版本，然后重新打开。',
        'start.environmentTitle': '环境检查',
        'start.dataTitle': '数据与模式',
        'start.nodeLabel': 'Node.js',
        'start.platformLabel': '平台',
        'start.dshLabel': 'DSH',
        'start.npmLabel': 'npm',
        'start.dataLabel': 'rhythm.json',
        'start.modesLabel': '可用模式',
        'start.supported': '符合最低要求',
        'start.unsupported': '需要 Node.js 22+',
        'start.tested': '已验证',
        'start.untested': '尚未验证（不作兼容声明）',
        'start.notDetected': '未检测',
        'start.npmOptional': '未检测（运行期不需要）',
    'start.dshMatches': '与插件声明一致',
    'start.dshMismatch': '与插件声明不一致',
    'start.dshInvalidManifest': '插件声明中的 DSH 版本要求无法读取',
    'start.dshUnverified': '插件已加载，但无法读取运行时版本',
        'start.dshNotDetected': '未检测到 DSH，仍可使用本地文件工具',
        'start.mode.plugin': 'DSH 插件模式',
        'start.mode.document': '本地文件工具（命令行）',
        'start.modeAvailable': '可用',
        'start.modeUnavailable': '当前不可用',
        'start.warning.platform': '此平台尚未验证；当前不声明兼容。',
        'start.initializePreview': '安全默认状态',
        'start.initializePath': '将创建：',
        'start.initializeExplain': '将写入 schema_version:1 的最低限度配置（默认作息 23:00–07:00），并把它设为当前数据源。不会覆盖已有文件；创建后会重新读取并验证。',
        'start.prepareInitialize': '预览安全默认值',
        'start.confirmInitialize': '确认创建安全默认状态',
        'start.cancel': '取消',
        'start.initialized': '安全默认状态已创建，并已重新读取验证。',
        'start.openOverview': '打开总览',
        'start.openSource': '打开数据源',
        'start.sourceNone': '未选择数据源',
        'start.agentTitle': '也可以直接对 Agent 说',
        'start.agentReadyHint': '在对话里用自然语言提出修改，不必打开终端或修改 JSON：',
        'start.agentNeedsSetupHint': '在对话里对 Agent 说这句话，就可以开始设置：',
        'start.agentReadyExample1': '把作息改成 22:15 睡、07:00 起，先给我看预览。',
        'start.agentReadyExample2': '请撤销刚才的作息修改。',
        'start.agentNeedsSetupExample': '请检查 Soulheart，预览安全默认初始化，并在写入前让我确认。',
        'start.agentSafety': 'Agent 会先读取状态或生成预览；真正写入前，DSH 会弹出授权请求。你可以拒绝；拒绝不会修改数据。',
        'start.agentScope': '目前在对话中已接入：安全默认初始化、作息与内部心跳、每日计划，以及 C 心情（包括 Agent 自身事件）的预览与确认操作。其他客制化仍在开发中。如果 Agent 的修改被自动拒绝，请查看当前 DSH 会话的审批策略是否为“从不询问”；它需要允许你逐次确认。',
        'start.agentReadyExample3': '把今天的小计划改成“整理笔记”，待办只保留“写周报”和“散步”。',
        'start.changeTitle': '由 Agent 所做的最近修改',
        'start.changeEmpty': '还没有由 Agent 进行的修改。上面的示例会先预览，确认后才写入。',
        'start.changeInitialize': '安全默认初始化',
        'start.changeSchedule': '作息修改',
        'start.changeDaily': '每日计划修改',
        'start.changeStatusPreviewed': '等待确认',
        'start.changeStatusApplied': '已应用',
        'start.changeStatusUndone': '已撤销',
        'start.changeStatusPartial': '撤销未完全成功',
        'start.changeStatusExpired': '预览已过期',
        'start.changeUndo': '撤销这次修改',
        'start.changeUndoConfirm': '确认撤销？会再次检查文件没有被其他操作改动。',
        'start.changeUndoConfirmYes': '确认撤销',
        'start.changeUndoCancel': '取消',
        'start.changeUndoDone': '已撤销这次修改。',
        'start.changeUndoFailed': '撤销没有完成：{reason}',
    'start.historyWarning': '最近修改历史未能写入磁盘。当前修改本身已成功，但重启后这条记录可能无法撤销；请检查 DSH 设置目录的写入权限。',
    'start.historyActionWarning': '最近一次历史操作没有完成，部分文件可能已经发生变化。请查看上方结果的逐域说明，修复原因后再重试。',
    'start.historyCorrupt': '该域的最近修改历史文件存在损坏、版本不符或无法读取；为避免静默覆盖，该域不会写入新的历史记录。主状态修改本身不受影响。请备份并修复该历史文件后再重启。',
    'start.historyEpochBroken': '最近修改历史的“清空代次”标记损坏或无法读取，无法确认哪些历史记录仍可信。系统未改动该域的历史文件，也不会自动隔离或重建代次；请先备份该域对应的 *-plan-history.json 与其 .clear-epoch.json 标记，再由有权限的人核对并恢复标记。',
    'start.historyResetIncomplete': '该域上一次“隔离损坏历史”没有完成：原历史仍保留在原文件或已核验的隔离副本中，系统已锁定该域，直到隔离完成前不会写入或信任旧记录。请再次确认“隔离损坏历史并重新开始”以完成恢复；不要删除 .reset-pending.json 或替换原文件。',
    'start.historyResetPendingInvalid': '该域的待恢复标记文件损坏或字段无效，系统无法确认要保全的原件或已核验副本。本次没有改动该域的任何文件。请保留原文件、.reset-pending.json 与 .corrupt-* 文件，核对来源后再处理；不要删除、覆盖或盲目重试。',
    'start.historyResetNeedsInspection': '操作需要人工核对：{reason}。已发生更改的域：{changed}；未执行的域：{notAttempted}。请保留所有历史文件、.reset-pending.json 与 .corrupt-* 副本，核对来源后再处理；不要覆盖或盲目重试。',
    'start.historyDomainSetup': '初始化设置',
    'start.historyDomainSchedule': '作息修改',
    'start.historyDomainDaily': '每日计划修改',
    'start.historyPartialFailed': '操作只完成了一部分。已发生更改的域：{changed}；未执行的域：{notAttempted}；失败原因：{reason}。已发生的更改不会回滚。检查相应历史文件后，可再次执行同一操作；系统会重新预检每个域。',
    'start.historyPreflightFailed': '操作未开始：{reason}。预检未通过，所有域的历史文件都未被本次操作改动。修复标记或损坏文件后再试。',
    'start.historyExecuteFailedNoChange': '操作未完成且没有改动历史文件：{reason}。修复原因后可重试。',
    'start.historyRefreshAfterSuccess': '操作已完成，但随后刷新界面失败：{reason}。当前显示的操作结果仍有效；请手动刷新，不要重复执行同一操作。',
    'start.historyRefreshAfterFailure': '界面刷新也失败了：{reason}。上面的操作结果仍有效，请手动刷新；不要重复执行同一操作。',
    'start.historyReset': '隔离损坏历史并重新开始',
    'start.historyResetConfirm': '会先把损坏的历史文件改名保存到同一目录（.corrupt-…）并核对原件，再推进清空代次、清空当前历史。若改名或核对失败，原文件会保留并显示“隔离未完成”，之后可再次确认以继续；不会修改 rhythm.json 状态数据。每次隔离时，每个历史类别只保留最近 5 份损坏副本；更旧的副本会被永久删除。',
    'start.historyResetConfirmYes': '确认隔离损坏历史',
    'start.historyResetCancel': '取消',
    'start.historyResetDone': '损坏的历史文件已改名保存到同一目录；新修改可以重新写入历史。',
    'start.historyResetFailed': '隔离历史失败：{reason}',
    'start.historyClear': '清空已保存的修改历史',
    'start.historyClearConfirm': '会永久删除设置目录中 setup / schedule / daily 的 plan-history 文件里的已保存记录。当前状态数据与自动备份不受影响；之后无法再从 Dashboard 撤销旧修改。',
    'start.historyClearConfirmYes': '确认清空修改历史',
    'start.historyClearCancel': '取消',
    'start.historyClearDone': '已清空保存的修改历史。当前状态数据未变。',
    'start.historyClearFailed': '清空历史失败：{reason}',
    'tab.routine': '作息',
        'tab.mood': '心情',
        'tab.diary': 'F 日记',
        'tab.autonomy': '自主',
        'tab.life': '自主生活',
        'tab.continuity': '个体连续性',
        'tab.g': 'G 主动沟通',
        'tab.h': 'H 记忆',
    'tab.j': 'J 知识',
    'card.jKnowledge': 'J 知识库',
    'console.card.j-knowledge.desc': 'J 的本地知识来源、学习方向与最近学习结果；默认不显示正文。',
    'mood.title': 'C 心情与变化',
    'mood.subtitle': '用户自述账本与 Agent 自身模拟状态相互独立，按工作区绑定。预览不写盘；应用前会再核对版本。',
    'mood.loading': '正在读取 C 心情账本…',
    'mood.failed': '操作没有完成：{code}',
    'mood.applied': '已应用，页面已回读更新。',
    'mood.workspace': '工作区（账本绑定）',
    'mood.workspaceHint': '每个工作区只能访问自己的账本；切换工作区是显式操作。',
    'mood.noWorkspace': '没有可用工作区；账本访问默认关闭。',
    'mood.refresh': '重新读取',
    'mood.legacyTitle': '旧版 rhythm.json.mood · 主体未确认',
    'mood.legacyBody': '原值原样保留；不参与新历史，也不会自动归给用户或 Agent。',
    'mood.legacyNone': '无旧版原值',
    'mood.userTitle': '用户自述',
    'mood.userSubtitle': '只写入 self_report。观察与推断仅预留，不自动生成。',
    'mood.userEmpty': '还没有用户自述记录。',
    'mood.add': '添加自述',
    'mood.previewAdd': '预览新增',
    'mood.previewCorrect': '预览更正',
    'mood.saveCorrect': '更正这条',
    'mood.undo': '撤销上次更改',
    'mood.delete': '删除（可撤销）',
    'mood.purge': '永久删除…',
    'mood.cancelEdit': '取消编辑',
    'mood.recordDeleted': '已删除（可撤销）',
    'mood.rev': '修订 {n}',
    'mood.occurredDate': '发生日期（YYYY-MM-DD）',
    'mood.occurredTime': '发生时刻（HH:mm，可留空）',
    'mood.timeZone': '时区（IANA）',
    'mood.text': '原话',
    'mood.reason': '用户明确说过的原因（可留空）',
    'mood.channel': '来源：{kind} / {channel}',
    'mood.recordedAt': '录入 {time}',
    'mood.previewTitle': '确认将要应用的变更',
    'mood.confirmApply': '确认应用',
    'mood.confirmPurge': '确认永久删除（不可撤销）',
    'mood.cancelPreview': '取消预览',
    'mood.hardDeleteWarning': '彻底删除会移除这条记录及全部修订；自动备份和已导出的副本仍可能含有它。此操作不可撤销。',
    'mood.agentTitle': 'Agent 自身模拟状态',
    'mood.agentSubtitle': '默认关闭；只由 Agent 自己的事件评估、设置与时间派生，不接受用户账本输入。',
    'mood.agentOff': '未启用',
        'mood.agentUnreadable': 'Agent 心情账本无法读取（{status}）。',
        'mood.userUnreadable': '用户心情账本无法读取（{status}）。',
        'mood.userUnreadableHint': '在修复用户账本前不显示用户自述，也不提供新增、更正、删除或预览控件；Agent 自身账本不受影响。',
    'mood.agentEnableUnknown': '启用状态：未知（无法读取）。在修复账本前不显示派生状态，也不提供启用、停用、重置或设置按钮。',
    'mood.agentOn': '已启用',
    'mood.agentEnable': '启用（预览）',
    'mood.agentDisable': '停用（预览）',
    'mood.agentReset': '重置到基线（预览）',
    'mood.agentSim': '模拟内部状态，不是真实情感，也不是关于用户的事实。',
    'mood.baseline': '基线',
    'mood.current': '当前派生状态',
    'mood.evaluatedAt': '计算于 {time}',
    'mood.contributions': '生效贡献（事件 × 衰减）',
    'mood.noContrib': '当前没有生效事件。',
    'mood.events': 'Agent 自身事件',
    'mood.noEvents': '还没有 Agent 自身事件。',
    'mood.eventVoid': '撤回事件',
    'mood.eventRestore': '恢复事件',
    'mood.eventMeta': '事件 {id} · {status} · 修订 {rev}',
    'mood.settingsTitle': '客制化基线 / 强度 / 半衰期',
    'mood.valence': '愉悦度',
    'mood.energy': '能量',
    'mood.tension': '紧绷度',
    'mood.impactScale': '影响强度（0–3）',
    'mood.halfLife': '恢复半衰期（分钟）',
    'mood.previewSettings': '预览设置',
    'mood.agentEventNote': 'Agent 事件只能由已启用的 Agent 自身工具记录，Dashboard 只能查看、撤回或恢复。',
    'routine.title': 'A 作息配置',
    'routine.subtitle': '独立 A 配置是唯一生效来源。这里只预览、确认保存和撤销作息；心跳默认关闭，保存不会授予持续调度权限。',
    'routine.loading': '正在读取 A 作息配置…',
    'routine.unavailable': '此快照没有 A 作息数据，请刷新。',
    'routine.statusLabel': 'A 配置状态',
    'routine.status.missing': '尚未配置',
    'routine.status.valid': '已保存',
    'routine.status.invalid': '格式无效',
    'routine.status.unreadable': '无法读取',
    'routine.crossDay': '跨日',
    'routine.sameDay': '同日',
    'routine.savedIntro': '当前 A 配置：{sleep} 入睡 → {wake} 醒来（{cross}），时区 {zone}。',
    'routine.noConfig': '尚无 A 独立配置。可以使用下面的自然语言预览或手动字段；A 配置未创建前，旧 rhythm.json 不会被当作生效作息。',
    'routine.invalidConfig': 'A 配置文件无效：{reason}。没有把它当成默认值，也没有覆盖它；请先备份并检查文件。',
    'routine.unreadableConfig': 'A 配置文件当前无法读取：{reason}。没有显示替代数据。',
    'routine.heartbeatOff': 'A2 心跳激活默认关闭。保存只是作息配置，不授予持续调度权限，也不会创建或修改 DSH 任务；宿主中已有心跳任务由原功能管理，下方显示只读观测。',
    'routine.observedHeartbeat': '宿主现有心跳观测：状态 {status}，任务数 {count}（只读；不是由 A2 启用）。',
    'routine.historyWarning': 'A 配置修改历史异常：{reason}。历史可能不完整或不能在重启后撤销；当前配置读回仍独立显示，请保留备份并检查该文件。',
    'routine.forecastTitle': '当前 A 配置的只读预测',
    'routine.forecastDate': '本地日期：{date}',
    'routine.now': '现在：{time}（当地）',
    'routine.phaseSleep': '当前计划：睡眠窗内（静默）',
    'routine.phaseAwake': '当前计划：清醒时段',
    'routine.nextBoundary': '下一次状态边界：{time} → {target}',
    'routine.targetSleep': '进入计划睡眠窗',
    'routine.targetAwake': '离开计划睡眠窗',
    'routine.nextHeartbeat': '下一次预计心跳：{time}',
    'routine.heartbeatReason': '原因：{reason}；跳过 {skipped} 个睡眠窗候选，不补发。',
    'routine.reason.sleep-window-skip': '睡眠窗跳过',
    'routine.reason.next-cycle': '下一周期',
    'routine.windowsTitle': '生效窗口（当前快照，只读）',
    'routine.window.profile': '常规',
    'routine.window.override': '临时',
    'routine.windowLine': '{source}：{start} → {end}',
    'routine.overridesTitle': '临时覆盖',
    'routine.noOverrides': '没有临时覆盖。',
    'routine.overrideLine': '{start} → {end}（覆盖 {date} 开始的窗口）',
    'routine.newPreviewTitle': '新作息预览',
    'routine.zoneLabel': '时区（IANA，必须显式）',
    'routine.zoneHint': '例如 Asia/Shanghai。旧 rhythm.json 没有时区字段，迁移时也需要在这里显式选择。',
    'routine.nlTitle': '自然语言提出',
    'routine.nlLabel': '用一句话描述（只预览，不直接保存）',
    'routine.nlPlaceholder': '例如：以后 23 点睡，早上 7 点起，今晚临时改成凌晨 1 点到 9 点',
    'routine.fillExample': '填入示例',
    'routine.previewNL': '预览这句话',
    'routine.manualTitle': '直接修改字段（同样只预览）',
    'routine.sleepLabel': '入睡（HH:mm）',
    'routine.wakeLabel': '起床（HH:mm）',
    'routine.intervalLabel': '预览周期（分钟）',
    'routine.anchorLabel': '预览锚点（当地 HH:mm）',
    'routine.anchorNote': '预览锚点和周期只用于展示预计心跳，不是启用锚点，也不授予调度权限。',
    'routine.previewManual': '预览字段修改',
    'routine.migrationTitle': '旧 rhythm.json 只读迁移',
    'routine.migrationAvailable': '旧 rhythm.json 可读：{sleep} → {wake}（日期 {date}）。迁移先预览；旧文件永远不会被修改，迁移后可撤销。',
    'routine.migrationUnavailable': '旧 rhythm.json 当前不可读或不完整（{status}），迁移不可用。',
    'routine.migrationPreview': '从旧 rhythm.json 预览迁移',
    'routine.migrationNeedsNoConfig': '已有 A 配置；旧 rhythm 迁移只在尚无 A 配置时可用。',
    'routine.previewTitle': '预览（尚未保存）',
    'routine.previewSource': '来源：{source}',
    'routine.source.structured': '字段修改',
    'routine.source.natural-language': '自然语言',
    'routine.source.legacy-rhythm': '旧 rhythm 迁移',
    'routine.previewTimezone': '时区：{zone}（{offset}）',
    'routine.previewRegular': '常规作息：{sleep} 入睡 → {wake} 醒来（{cross}）',
    'routine.previewOverrides': '临时窗口：{list}',
    'routine.previewNoOverride': '无',
    'routine.previewPhase': '当前计划：{phase}',
    'routine.previewNextBoundary': '下一次边界：{time}',
    'routine.previewNextHeartbeat': '下一次预计心跳：{time}',
    'routine.previewSkipped': '睡眠窗跳过 {n} 个候选；不补发。',
    'routine.previewReady': '预览已生成；尚未保存。',
    'routine.previewInvalidated': '输入已修改，旧预览已失效；请重新预览后才能保存。',
    'routine.previewAnchorLine': '预览周期：每 {interval} 分钟；预览锚点：{anchor}；预览起算：{reference}（本地）',
    'routine.refreshed': '已重新读取当前快照。',
    'routine.confirmSave': '确认保存 A 配置',
    'routine.cancelPreview': '取消预览',
    'routine.saved': '已保存 A 作息配置；重启后可读回。本次保存不授予调度权限，心跳仍关闭。',
    'routine.cancelled': '已取消预览；A 配置与旧 rhythm.json 都没有变化，也未创建任务或消息。',
    'routine.refresh': '刷新读回',
    'routine.refreshFailed': '刷新读取失败：{reason}。请手动刷新，不要盲目重复操作。',
    'routine.applyFailed': '保存 A 配置失败：{reason}',
    'routine.cancelFailed': '取消预览失败：{reason}',
    'routine.historyTitle': 'A 配置修改记录（Dashboard 撤销）',
    'routine.historyEmpty': '暂无 A 配置修改记录。',
    'routine.planSummary': '常规 {sleep} → {wake}，时区 {zone}，临时覆盖 {n} 项',
    'routine.status.applied': '已保存',
    'routine.status.undone': '已撤销',
    'routine.status.previewed': '预览中',
    'routine.undo': '撤销这次修改',
    'routine.confirmUndo': '确认撤销',
    'routine.undoNote': '撤销只恢复 A 独立配置；不会修改 rhythm.json，也不会授予或重建任何调度授权。仅当当前 A 配置仍是这次修改的 revision 时才会执行。',
    'routine.undone': '已撤销；A 配置恢复为修改前。未改动 rhythm.json，心跳仍关闭。',
    'routine.undoFailed': '撤销失败：{reason}',
    'routine.errorEmpty': '请先输入一句作息描述。',
    'routine.errorEqual': '入睡和起床时间相同；没有保存，原配置不变。',
    'routine.errorZone': '时区无效；请填 IANA 时区，如 Asia/Shanghai。',
    'routine.errorTime': '时间格式应为 HH:mm（00:00–23:59）。',
    'routine.errorExpired': '预览已过期；配置未改，请重新预览。',
    'routine.errorStale': 'A 配置已被其他写入改变；为保护当前内容，本次操作未执行。请重新预览或刷新。',
    'routine.errorGap': '临时窗口的本地时间在夏令时切换中不存在；请重新选择时间。',
    'routine.errorAmbiguous': '临时窗口的本地时间在夏令时重复小时出现两次；当前 A2 界面不提供偏移选择按钮，请改选一个不重复的本地时间后再预览。',
    'routine.errorOverlap': '配置中的常规/临时窗口与相邻窗口重叠；没有保存，请调整临时窗口。',
    'routine.errorMissing': '尚无当前 A 配置，无法只补一个临时窗口；请同时说常规入睡与起床时间。',
    'routine.errorLegacy': '当前没有可用的旧 rhythm.json 作息数据。',
    'routine.errorExists': '已有 A 独立配置；请用正常预览修改，迁移仅用于尚未配置时。',
    'routine.errorWrite': '写入未成功或未通过读回校验；可能保持原配置，请查看当前读回状态与备份。',
    'routine.errorSearchLimited': '在 32 个本地日内没有可展示的预计心跳；预览未保存。',
    'routine.errorGeneric': '操作未成功：{reason}。',
    'routine.aheart.title': 'A 心跳（正式入口）',
    'routine.aheart.subtitle': '保存作息不会自动授权。单独确认后，由 Soulheart 插件计时器产生内部节律事件；不会发送消息、唤醒 Agent 或创建 DSH 调度任务。',
    'routine.aheart.state.off': '已关闭',
    'routine.aheart.state.active': '运行中',
    'routine.aheart.state.paused': '已暂停',
    'routine.aheart.state.needs-attention': '需要处理',
    'routine.aheart.stateLine': '状态：{state}。{reason}',
    'routine.aheart.reason.not-authorized': '尚未授权启用。',
    'routine.aheart.reason.authorization-paused': '已暂停；可恢复。',
    'routine.aheart.reason.configuration-changed': '配置已变化，旧授权已暂停；需重新确认授权。',
    'routine.aheart.reason.routine-config-unavailable': '作息配置当前不可用，心跳保持停止。',
    'routine.aheart.reason.routine-config-missing': '尚未配置作息，无法授权启用。',
    'routine.aheart.reason.routine-config-invalid': '作息配置无效，心跳保持停止。',
    'routine.aheart.reason.routine-config-unreadable': '作息配置无法读取，心跳保持停止。',
    'routine.aheart.reason.authorization-revoked': '授权已取消或已撤销；如需启用请重新确认。',
    'routine.aheart.reason.activation-not-registered': '授权未在宿主登记，心跳保持停止。',
    'routine.aheart.reason.activation-registration-mismatch': '授权登记与账本不一致，心跳保持停止。',
    'routine.aheart.reason.activation-state-mismatch': '授权状态在宿主与账本间不一致，心跳保持停止。',
    'routine.aheart.reason.session-missing': '绑定的会话不存在，心跳已暂停。',
    'routine.aheart.reason.session-check-failed': '无法核实绑定的会话，心跳已暂停。',
    'routine.aheart.reason.session-unavailable': '绑定的会话当前不可用，心跳已暂停。',
    'routine.aheart.reason.session-validator-unavailable': '宿主没有提供会话校验，心跳保持停止。',
    'routine.aheart.reason.session-store-unavailable': '宿主会话存储不可用，心跳保持停止。',
    'routine.aheart.reason.timer-not-armed': '计时器尚未就绪；请刷新或重新启用。',
    'routine.aheart.reason.timer-unavailable': '宿主未提供可用计时器，心跳保持停止。',
    'routine.aheart.reason.timer-schedule-failed': '无法安排下一次计时，心跳保持停止。',
    'routine.aheart.reason.timer-arm-failed': '计时器启动失败，心跳已暂停。',
    'routine.aheart.reason.ledger-invalid': '心跳账本无效；已保持停止。请保留备份并检查。',
    'routine.aheart.reason.host-authorization-without-ledger': 'Host 仍有授权记录，但心跳账本缺失；请先确认取消授权。',
    'routine.aheart.reason.host-authorization-check-failed': '无法核实 Host 授权记录，心跳保持停止。',
    'routine.aheart.reason.host-authorization-revoke-failed': '无法撤销 Host 中的授权记录，心跳保持停止。',
    'routine.aheart.reason.session-check-mismatch': '会话校验与当前授权不匹配，心跳保持停止。',
    'routine.aheart.reason.generic': '原因：{reason}。',
    'routine.aheart.configScope': '配置范围：{zone}，{sleep} → {wake}',
    'routine.aheart.sessionLabel': '绑定会话（来自宿主会话列表）',
    'routine.aheart.intervalLabel': '心跳周期（分钟，1–1440）',
    'routine.aheart.sessionHint': '会话 ID 由宿主提供，只读元数据；不读取消息正文。',
    'routine.aheart.noSessions': '宿主当前没有列出可用会话，暂时不能授权。',
    'routine.aheart.sessionOption': '{id}（{kind}）',
    'routine.aheart.sessionLive': '活动',
    'routine.aheart.sessionPersisted': '已保存',
    'routine.aheart.sessionUnknown': '可用性未明',
    'routine.aheart.authorize': '查看授权说明',
    'routine.aheart.confirmAuthorize': '确认授权启用',
    'routine.aheart.confirmCancel': '确认',
    'routine.aheart.back': '返回',
    'routine.aheart.authorizeExplain': '将授权 Soulheart 为会话 {session} 按当前作息每 {interval} 分钟产生一次内部节律事件。仅在当前配置修订、绑定会话和授权版本仍一致时有效；配置变更或会话失效会暂停并等待重新确认。可随时暂停或取消；取消先撤销授权再清理计时器。不会发送消息、唤醒 Agent、调用模型或创建 DSH 调度任务。',
    'routine.aheart.pause': '暂停心跳',
    'routine.aheart.resume': '恢复心跳',
    'routine.aheart.cancelAuthorization': '取消授权',
    'routine.aheart.cancelExplain': '取消会先撤销授权，再清理计时器；作息配置保留。旧授权无法恢复，如需再次启用必须重新确认。',
    'routine.aheart.authorization': '当前授权：会话 {session} · 每 {interval} 分钟 · 版本 {version} · 配置修订 {revision}',
    'routine.aheart.nextDue': '下一次正式计划：{time}',
    'routine.aheart.noNextDue': '下一次正式计划：暂无（当前未运行或需要处理）。',
    'routine.aheart.lastResultTitle': '最近一次结果',
    'routine.aheart.noResult': '尚无心跳结果。',
    'routine.aheart.resultLine': '{time} · {outcome} · {reason}',
    'routine.aheart.outcome.internal-event-accepted': '内部事件已接受',
    'routine.aheart.outcome.blocked': '已拦截',
    'routine.aheart.outcome.missed': '已过期跳过',
    'routine.aheart.reason.allowed': '允许',
    'routine.aheart.reason.overdue': '过期',
    'routine.aheart.reason.quiet-window': '静默窗',
    'routine.aheart.reason.stale-callback': '旧授权回调',
    'routine.aheart.reason.config-changed': '配置已变化',
    'routine.aheart.reason.session-mismatch': '会话不一致',
    'routine.aheart.reasonCode': '原因：{reason}',
    'routine.aheart.cleanupError': '计时器清理失败：{error}。授权状态另行显示，不能视为已完成清理。',
    'routine.aheart.savedNote': '保存作息只改配置；必须单独确认授权才会启用。',
    'routine.aheart.unsupported': '心跳状态暂不可用。',
    'routine.aheart.error': '心跳操作未成功：{reason}。',
    'routine.aheart.authorized': '已授权并启动 A 内部心跳；请以下方刷新后的正式计划为准。',
    'routine.aheart.pausedMsg': 'A 内部心跳已暂停；作息配置保留。',
    'routine.aheart.resumedMsg': 'A 内部心跳已恢复；下一次合法时点已重算，不追补。',
    'routine.aheart.cancelledMsg': 'A 心跳授权已取消；作息配置保留。',
    'routine.aheart.intervalInvalid': '心跳周期必须是 1–1440 的整数分钟。',
    'routine.aheart.previewImpact': '保存这份预览或撤销历史修改会改变配置修订；现有 A 心跳授权将暂停，需要重新确认，不会自动启用新计划。',
    'routine.aheart.dynamic.title': '动态心跳（许愿方案）',
    'routine.aheart.dynamic.subtitle': '预览→保存→单独授权是三步。预览不读取 C 状态、不写盘、不启动计时；保存也不等于启用。手动表单与 Agent 对话共用同一份方案。',
    'routine.aheart.dynamic.formTitle': '手动填写节奏',
    'routine.aheart.dynamic.baseLabel': '基准周期（分钟，1–1440）',
    'routine.aheart.dynamic.minLabel': '最短间隔（分钟）',
    'routine.aheart.dynamic.maxLabel': '最长间隔（分钟）',
    'routine.aheart.dynamic.randomLabel': '有界随机 ±（分钟）',
    'routine.aheart.dynamic.routineLabel': '作息偏移（分钟，可负）',
    'routine.aheart.dynamic.personaLabel': 'I 结构化规则偏移（分钟，可负）',
    'routine.aheart.dynamic.stateEnable': '允许按 C Agent 能量调整（只读本工作区已启用的 agent 状态）',
    'routine.aheart.dynamic.stateDirection': '能量高于基线时',
    'routine.aheart.dynamic.stateEarlier': '提前（间隔变短）',
    'routine.aheart.dynamic.stateLater': '推后（间隔变长）',
    'routine.aheart.dynamic.stateMaxLabel': '状态最大偏移（分钟）',
    'routine.aheart.dynamic.sleepPauseLabel': '静默窗内不触发，顺延到醒来',
    'routine.aheart.dynamic.preview': '预览动态方案（不保存）',
    'routine.aheart.dynamic.previewTitle': '动态方案预览',
    'routine.aheart.dynamic.previewMeta': '时区 {zone} · 最快 {fastest} 分钟 · 最慢 {slowest} 分钟；预览有效至 {expires}。',
    'routine.aheart.dynamic.previewBound': '实际等待范围：{min}–{max} 分钟 · 允许时段 {sleep}–{wake} · {sleepText}',
    'routine.aheart.dynamic.sleepOn': '静默窗顺延已开启',
    'routine.aheart.dynamic.sleepOff': '静默窗顺延关闭',
    'routine.aheart.dynamic.original': '原已保存方案：{summary}',
    'routine.aheart.dynamic.proposed': '拟保存方案：{summary}',
    'routine.aheart.dynamic.noOriginal': '当前没有已保存的动态方案。',
    'routine.aheart.dynamic.previewAt': '中性随机值模拟：下一次 {time}，延时 {delay} 分钟（基准 {base} + 作息 {routine} + 状态 {state} + I {persona} + 随机 {random}）。',
    'routine.aheart.dynamic.previewDeferred': '原候选 {from} 落入静默窗，已顺延至 {to}。',
    'routine.aheart.dynamic.sourceCOn': 'C Agent 能量：启用后仅在排程时读取；预览不读取。',
    'routine.aheart.dynamic.sourceCOff': 'C Agent 能量：当前关闭，不读取。',
    'routine.aheart.dynamic.sourceI': 'I 结构化数值：{value} 分钟（仅显式确认的整数，不从人设散文推断）。',
    'routine.aheart.dynamic.sourceRoutine': '作息偏移：{value} 分钟（显式确认的常量）。',
    'routine.aheart.dynamic.sourceMissing': '缺失或无权读取 C 时：状态偏移按 0 处理，其余规则仍生效。',
    'routine.aheart.dynamic.oneShotTitle': '一次性调整（只接受一次）',
    'routine.aheart.dynamic.oneShotSubtitle': '仅在动态心跳已授权运行时可用。提议一次有界偏移；可以修改偏移/有效分钟后重新预览、拒绝，或关闭已接受但未使用的调整；只接受一次。它只在下次新排定的动态周期生效一次；使用后或到期即失效，不改长期方案或偏好。',
    'routine.aheart.dynamic.oneShotDeltaLabel': '一次性偏移（分钟；正数=慢一点，负数=早一点）',
    'routine.aheart.dynamic.oneShotExpiryLabel': '有效时间（从现在起的分钟）',
    'routine.aheart.dynamic.oneShotPreview': '预览一次性调整（不写盘）',
    'routine.aheart.dynamic.oneShotPreviewTitle': '一次性调整提议',
    'routine.aheart.dynamic.oneShotProposal': '偏移 {delta} 分钟；接受后至 {expires} 前未使用即失效；最多只在下一次新排定的动态周期生效一次。',
    'routine.aheart.dynamic.oneShotAccept': '只接受一次',
    'routine.aheart.dynamic.oneShotReject': '拒绝',
    'routine.aheart.dynamic.oneShotAccepted': '已接受一次性调整；只在下次新排定的动态周期生效一次，不改长期方案。',
    'routine.aheart.dynamic.oneShotRejected': '已拒绝一次性调整提议。',
    'routine.aheart.dynamic.oneShotClose': '关闭这次调整',
    'routine.aheart.dynamic.oneShotClosed': '已关闭这次一次性调整；长期方案未变，已经用掉的一次性调整不会退回。',
    'routine.aheart.dynamic.oneShotPending': '已接受的一次性调整：偏移 {delta} 分钟；至 {expires} 前未使用即失效。',
    'routine.aheart.dynamic.oneShotLast': '上次一次性调整：{outcome}（{delta} 分钟）',
    'routine.aheart.dynamic.oneShotOutcome.used': '已使用一次',
    'routine.aheart.dynamic.oneShotOutcome.expired': '未使用已到期',
    'routine.aheart.dynamic.oneShotOutcome.superseded': '因授权/方案变化已作废',
    'routine.aheart.dynamic.oneShotOutcome.superseded-on-authorization': '因重新授权已作废',
    'routine.aheart.dynamic.oneShotOutcome.superseded-by-fixed': '因切回固定心跳已作废',
    'routine.aheart.dynamic.oneShotOutcome.cancelled': '因取消授权已作废',
    'routine.aheart.dynamic.oneShotOutcome.closed': '用户已关闭',
    'routine.aheart.dynamic.save': '保存方案（不启用）',
    'routine.aheart.dynamic.saved': '动态方案已保存；尚未授权启用，原有心跳保持不变。',
    'routine.aheart.dynamic.noPlan': '还没有已保存的动态方案。',
    'routine.aheart.dynamic.savedStatus': '已保存方案（修订 {revision}）：基准 {base} 分钟，范围 {min}–{max}；随机 ±{random}；作息偏移 {routine}；I 偏移 {persona}；{state}。',
    'routine.aheart.dynamic.proposedStatus': '拟保存方案（修订 {revision}）：基准 {base} 分钟，范围 {min}–{max}；随机 ±{random}；作息偏移 {routine}；I 偏移 {persona}；{state}。',
    'routine.aheart.dynamic.stateOff': 'C 状态规则关闭',
    'routine.aheart.dynamic.stateOn': 'C 状态规则：{direction}，最多 {max} 分钟',
    'routine.aheart.dynamic.authorizedPlan': '当前授权运行快照（方案修订 {revision}）：{summary}',
    'routine.aheart.dynamic.savedNotRunning': '已保存但尚未授权的方案不会运行；旧授权任务按自己的快照继续。',
    'routine.aheart.dynamic.runningMatches': '当前授权快照与已保存方案一致。',
    'routine.aheart.dynamic.authorize': '授权启用已保存方案',
    'routine.aheart.dynamic.authorizeExplain': '将撤销当前正在运行的固定或动态心跳授权，并为会话 {session} 启用这份动态方案（修订 {revision}）。只保留一个任务；交接失败会回滚或安全暂停。不会发送消息、唤醒 Agent、调用模型或创建 DSH 调度任务。',
    'routine.aheart.dynamic.confirmAuthorize': '确认单独授权启用',
    'routine.aheart.dynamic.authorizedMsg': '动态心跳已授权启用；下一次计划和原因已刷新。',
    'routine.aheart.dynamic.authorization': '动态授权：会话 {session} · 方案修订 {revision} · 策略 {strategy}',
    'routine.aheart.dynamic.lastSchedule': '已持久化本次排定：{time} · {delay} 分钟',
    'routine.aheart.dynamic.breakdown': '计算：基准 {base} + 作息 {routine} + 状态 {state} + I {persona} + 随机 {random} → {delay} 分钟（夹取区间 {min}–{max}）',
    'routine.aheart.dynamic.reasonLine': '原因码：状态 {state} · 随机 {random} · 夹取 {clamp} · 静默 {sleep}',
    'routine.aheart.dynamic.deferredLine': '静默顺延：原候选 {from} → {to}',
    'routine.aheart.dynamic.undo': '恢复上一份保存方案（不授权）',
    'routine.aheart.dynamic.undone': '已恢复上一份保存方案；不会恢复已撤销的授权，也不会启动计时。',
    'routine.aheart.dynamic.switchFixedHint': '要切回固定心跳：先暂停并取消当前动态授权，再用旧固定授权入口重新确认；旧授权不会自动复活。',
    'routine.aheart.dynamic.error': '动态心跳操作未成功：{reason}',
        'request.error': '状态读取失败',
        'tab.persona': '人设',
        'console.manage': '管理卡片',
        'console.manageTitle': '总览卡片',
        'console.manageHint': '总览只显示你主动添加的卡片。未添加或已移除的内容不占位，也不会触发额外读取。',
        'console.hideManager': '收起卡片管理',
        'console.directory': '可添加的卡片',
        'console.add': '添加',
        'console.added': '已添加',
        'console.remove': '移除',
        'console.up': '上移',
        'console.down': '下移',
        'console.selected': '当前展示顺序',
        'console.emptyTitle': '总览还是空的',
        'console.empty': '还没有添加卡片。按需要从目录里挑选一张；不添加就不会展示它的内容。',
        'console.cleared': '你已经主动清空总览。可以再次添加卡片。',
        'console.noWorkspace': '没有可绑定到 Host 工作区的布局；身份不明确时不会复用其他工作区或鱼的布局。',
        'console.unavailable': '无法读取卡片布局；当前不会显示任何卡片。',
        'console.restoreLegacy': '恢复旧版固定总览',
        'console.restoreLegacyHint': '只在你点击后恢复；新装用户不会自动得到旧版卡片。',
        'console.clearAll': '清空总览',
        'console.clearedTitle': '总览已清空',
        'console.actionFailed': '卡片布局操作未成功：{reason}',
        'console.general': '通用',
        'console.skipUnknown': '已安全跳过 {count} 个未知卡片。',
        'console.cardError': '这张卡片读取失败；其他卡片不受影响。',
        'console.retry': '重试',
        'console.availabilityFailed': '有 {count} 张卡片的可用性检查失败，未列入目录。',
        'console.moodUserCount': '用户自述 {count} 条',
        'console.moodAgentOn': 'Agent 已启用',
        'console.moodUserUnavailable': '用户账本不可用',
        'console.moodAgentOff': 'Agent 未启用',
        'console.moodAgentUnknown': 'Agent 读取状态未知',
        'console.moodDerived': 'Agent 派生：愉悦度 {valence} · 能量 {energy} · 紧绷度 {tension}',
        'console.personaSaved': '已保存，等待宿主挂接',
        'console.personaAttached': '已挂接，尚未验证生效',
        'console.personaVerified': '已验证生效',
        'console.personaEmpty': '尚未配置人设',
        'console.personaHelp': '{sources} 个来源 · {prefs} 条长期偏好',
        'console.routineValid': '{sleep} – {wake} · {timeZone}',
        'console.routineMissing': '尚未配置 A 作息',
        'console.card.source.desc': '当前数据源是否已连接，以及它的只读路径别名。',
        'console.card.rhythm.desc': 'rhythm.json 的读取状态；损坏时不会显示部分内容。',
        'console.card.today.desc': '今天的日期、静息窗口与今日计划。',
        'console.card.heartbeat.desc': '当前 A 心跳或同类任务的只读匹配状态。',
        'console.card.delivery.desc': '最近投递时间；没有记录时显示无记录。',
        'console.card.heartbeat-details.desc': '已有心跳任务的详细只读面板。',
        'console.card.dream.desc': '共享状态中的梦境记录；没有自动梦境生成。',
        'console.card.legacy-mood.desc': '旧版 rhythm.json.mood 原值；主体未确认，不迁移到 C 账本。',
        'console.card.dates.desc': '纪念日数量与最近日期；不提供提醒或调度。',
        'console.card.modules.desc': 'A–I 各模块的统一实现阶段汇总；详细状态在模块页。',
        'console.card.routine-summary.desc': 'A 独立作息的当前配置摘要；不授权心跳。',
        'console.card.mood-summary.desc': 'C 用户自述数量与 Agent 派生状态摘要，不显示原文。',
        'card.fDiary': 'F 日记摘要',
        'card.autonomy': '自主行为状态',
        'card.gProactive': 'G 本地提醒',
        'console.card.f-diary-summary.desc': '本地 F 日记数量、最近记录与隔离计数；不显示正文。',
        'console.card.autonomy-status.desc': '自主授权的阶段、预算、最近结果与下一次；不显示内部推理。',
        'console.card.g-proactive.desc': 'G 本地提醒中心、授权阶段与最近结果；不显示日记正文，不宣称后台或外部送达。',
        'console.fDiarySummary': '{count} 条可见日记 · {quarantined} 条隔离',
        'console.fDiaryLatest': '最近：{time}',
        'console.autonomySummary': '状态：{phase} · 今日模型调用 {used}/{limit}',
        'console.autonomyNext': '下次：{time}',
        'console.autonomyLast': '最近结果：{outcome}',
        'console.gSummary': '本地提醒 {count} 条 · 待核对 {pending}',
        'console.gNext': '下次可提醒：{time}',
    'autonomy.title': '自主行为',
    'life.title': '自主生活',
    'life.subtitle': '由 A 的既有心跳机会驱动；默认不启用，逐项确认后才在授权和本地预算内行动。',
    'card.life': '自主生活状态',
    'card.continuity': '个体连续性',
    'console.card.continuity-status.desc': '当前档案版本、待确认成长与快照/适配摘要；默认不采集、不应用。',
    'console.card.life-status.desc': '当前模式、最近活动、下次机会是否未知、跳过原因与今日预算；不含内部推理。',
    'console.lifeSummary': '阶段：{phase} · 今日活动 {used}/{limit}',
    'console.lifeNextUnknown': '下次机会：由 A 心跳决定，未知',
    'console.lifeLast': '最近：{outcome}（{reason}）',
        'autonomy.subtitle': '统一自主唤醒与模型调用默认关闭；只有单独确认后才会按预算运行。',
        'autonomy.phase.off': '未授权',
        'autonomy.phase.active': '已授权',
        'autonomy.phase.paused': '已暂停',
  'autonomy.phase.resting': '休息中',
  'autonomy.phase.needs-attention': '需要处理',
  'autonomy.phase.stop-pending': '停止待写入',
        'autonomy.outcome.quiet': '安静',
        'autonomy.outcome.rest': '休息',
        'autonomy.outcome.resting': '休息中',
        'autonomy.outcome.review': '只回顾',
        'autonomy.outcome.idea': '新想法',
        'autonomy.outcome.unauthorized': '未授权',
        'autonomy.outcome.unauthorized-action': '未授权动作',
        'autonomy.outcome.budget-exhausted': '预算耗尽',
        'autonomy.outcome.timeout': '模型超时',
        'autonomy.outcome.invalid-response': '无效响应',
        'autonomy.outcome.unknown-intent': '未知意图',
        'autonomy.outcome.expired-intent': '意图已过期',
        'autonomy.outcome.model-disabled': '模型未启用',
        'autonomy.outcome.model-unavailable': '模型不可用',
        'autonomy.outcome.model-error': '模型故障',
        'autonomy.outcome.late-result-discarded': '迟到结果已丢弃',
        'autonomy.outcome.fault': '故障',
        'autonomy.outcome.fault-interrupted': '被中断',
        'autonomy.outcome.context-failed': '上下文失败',
        'autonomy.outcome.diary-write': '已写日记',
        'autonomy.outcome.diary-write-unavailable': '写日记不可用',
        'autonomy.outcome.no-candidates': '无候选',
        'autonomy.outcome.unknown': '未知',
        'console.card.persona-status.desc': 'I 人设的已保存、已挂接、已验证状态；不显示人设原文。',
        'console.card.overview-notes.desc': '旧版总览里的能力与边界说明。',
        'persona.loading': '正在读取人设配置…',
        'persona.title': '人设与表达',
        'persona.subtitle': '先保护已有口吻，再经预览与确认修改。I 独立工作，不要求开启 A 或 H。',
        'persona.hostTitle': '保存与宿主挂接',
        'persona.savedYes': '已保存',
        'persona.savedNo': '尚未保存',
        'persona.attachedYes': '已挂接',
        'persona.attachedNo': '未挂接',
        'persona.verifiedYes': '已验证生效',
        'persona.verifiedNo': '未验证生效',
        'persona.hostNote': '“已保存”只表示写入本插件数据；“已挂接”表示已向 Host systemPrompt 注册；“已验证生效”表示 Host 的 assemble 里恰好包含一次本段文本。',
        'persona.sourceTitle': '人设来源',
        'persona.sourceHint': '只使用你主动粘贴或导入的来源，不扫描其他文件。相同段落键按优先级选取高者；锁定段落不会被静默覆盖。',
        'persona.sourceEmpty': '还没有人设来源。也可以只用下面的偏好。',
        'persona.label': '来源名称',
        'persona.key': '段落键',
        'persona.keyHint': '留空即用来源名称；相同键 = 冲突段落。',
        'persona.sourceText': '原文（保留你的措辞）',
        'persona.scope': '作用域',
        'persona.priority': '优先级',
        'persona.addSource': '预览新增来源',
        'persona.preferenceTitle': '已确认的长期偏好',
        'persona.preferenceHint': '这里只保存你确认过的长期修改，不保存临时表达。',
        'persona.preferenceEmpty': '还没有确认的长期偏好。',
        'persona.wishTitle': '先许个愿',
        'persona.wishHint': '临场表达不会变成长期规则；歧义先问。分析不写盘，确认前可以改、拒绝或关闭建议。',
        'persona.wishPlaceholder': '例如：以后工作时简洁些，平时照旧',
        'persona.wishAnalyze': '分析这句话',
        'persona.wishNotSaved': '仅作分析建议，没有写入人设。',
        'persona.kind.temporary': '临时表达：只影响当前约定的范围，不固化为长期规则。',
        'persona.kind.long_term': '长期修改：仍要先预览、确认后才会保存。',
        'persona.kind.joke': '像玩笑：不会当成长期规则。',
        'persona.kind.ambiguous': '有歧义：先问清对象与范围，不会自动保存。',
        'persona.previewForPreference': '把原话改为长期偏好并预览',
        'persona.historyTitle': '版本历史',
        'persona.historyEmpty': '还没有可回滚的版本。',
        'persona.rollback': '预览回滚到此版本',
        'persona.conflictsTitle': '段落冲突与锁定',
        'persona.conflictLine': '「{key}」有多条来源；优先级胜者：{winner}',
        'persona.conflictNone': '当前没有段落冲突。',
        'persona.preferences': '长期偏好',
        'persona.preferenceText': '偏好内容',
        'persona.addPreference': '预览新增长期偏好',
        'persona.removeSource': '移除来源',
        'persona.removePreference': '移除偏好',
        'persona.lockSource': '锁定',
        'persona.unlockSource': '解锁',
        'persona.locked': '已锁定',
        'persona.previewTitle': '请核对差异',
        'persona.confirm': '确认应用',
        'persona.cancel': '取消预览',
        'persona.applied': '已应用，页面已回读更新。',
        'persona.effectiveTitle': '当前有效运行提示',
        'persona.effectiveEmpty': '尚未生成运行提示；确认人设来源或长期偏好后才会挂接内容。',
        'persona.exportRedacted': '查看脱敏导出',
        'persona.exportHint': '导出仅含人设文本与范围，不含内部 ID、本机路径、时间戳。',
        'persona.exportCopy': '导出文本',
        'persona.exportHide': '收起导出',
        'persona.scope.global': '通用',
        'persona.scope.work': '工作场景',
        'persona.warningShort': '有锁定段落太短；系统只提示，没有删改锁定内容。',
        'persona.historyCount': '来源 {sources} · 偏好 {prefs}',
        'persona.actionError': '操作未成功：{code}',
        'persona.formError': '请填写名称和原文。',
        'persona.changedCount': '有 {count} 个未知状态。',
        'persona.badge': 'I 独立可用',
        'persona.raisePriority': '提高优先级',
        'persona.lowerPriority': '降低优先级',
        'persona.importTitle': '导入预览',
        'persona.importHint': '粘贴脱敏导出文本；先预览差异，确认前不写入。',
        'persona.importPreview': '预览导入',
        'persona.importInvalid': '导入文本不是有效的 Soulheart 人设导出。',
        'persona.previewDiff': '差异与范围',
        'tab.sleep': '睡眠与梦',
        'tab.days': '小日子',
        'tab.dates': '纪念日',
        'card.sleepSummary': '睡眠与梦摘要',
        'card.daySummary': '小日子与计划摘要',
        'card.datesSummary': '纪念日摘要',
        'console.card.sleep-summary.desc': '睡眠记录、今晚不记梦与已保存梦境数量；不显示梦境正文。',
        'console.card.day-summary.desc': '计划、提案与兴趣数量；不展示详情。',
        'console.card.dates-summary.desc': '纪念日数量、隐藏数量、候选与可提醒数量；不显示隐藏标题。',
        'console.sleepSummary': '{tracking} · {current} · 已存梦境 {dreams} · life 模拟梦 {life}',
        'console.sleepTrackingOn': '睡眠记录：开启',
        'console.sleepTrackingOff': '睡眠记录：关闭',
        'console.sleepNoCurrent': '当前无进行中的睡眠',
        'console.sleepCurrent': '当前有进行中的睡眠',
        'console.sleepNeedsConfirm': '当前睡眠待确认',
        'console.sleepSuppressed': '今晚不记梦：{date}（{tz}）',
        'console.sleepLegacy': '旧 rhythm 字段只读',
        'console.daySummary': '计划 {plans} · 进行中 {active} · 已暂停 {paused} · 待确认提案 {proposals} · 兴趣 {interests}',
        'console.datesSummary': '纪念日 {events} · 隐藏 {hidden} · 待确认候选 {candidates} · 可提醒 {eligible}',
        'g.sourceDates': '读取日期/纪念日提醒（单独授权，默认关闭）',
      },
      en: {
        nav: 'Soulheart',
        'panel.aria': 'Soulheart state and data-source panel',
        'header.kicker': 'Native DSH plugin · 4.13 series',
        'header.title': 'Soulheart',
        'header.lead': 'Dual-subject mood, opt-in cards, confirmed persona and local state.',
    'header.badge': 'Stable',
    'header.badgeCandidate': 'Release candidate',
        'notice.loadingTitle': 'Reading state…',
        'notice.loadingBody': 'The Soulheart Host service is reading rhythm.json and scheduled tasks.',
        'notice.okTitle': 'Real state loaded',
        'notice.okBody': 'Content comes from the located rhythm.json. Normal viewing does not write; initialisation (on Start or Data source), import, migration, and restore happen only after your confirmation. AI-generated content such as dreams is not a statement by the user.',
        'notice.unconfiguredTitle': 'No data source configured',
        'notice.unconfiguredBody': 'No rhythm.json path could be found. The plugin will not create one automatically; open Start to preview a safe default and confirm its creation.',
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
        'tab.source': 'Data source',
        'tab.modules': 'Modules',
        'overview.title': 'Overview',
        'overview.subtitle': 'State from the Host snapshot. Implementation, enablement, authorization and runtime are shown separately; unreadable state is not inferred as disabled. Writes happen only after confirmation.',
        'card.source': 'Data source connection',
        'card.rhythm': 'rhythm.json read status',
        'card.today': 'Today',
        'card.routine': 'A routine summary',
        'card.moodSummary': 'C dual-subject mood summary',
        'card.persona': 'I persona status',
        'card.heartbeat': 'Heartbeat task',
        'card.heartbeatDetails': 'Heartbeat task details',
        'card.delivery': 'Last delivery',
        'card.dream': 'Dream',
        'card.mood': 'Legacy mood value (subject unconfirmed)',
        'card.dates': 'Dates',
        'card.modules': 'Module implementation stages',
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
        'heartbeat.stateEmpty': 'No tasks',
        'heartbeat.stateUnknown': 'Not confirmed',
        'heartbeat.emptyHelp': 'There are currently no heartbeat task records.',
        'heartbeat.invalidSkipped': 'Ignored {count} invalid task record(s).',
        'heartbeat.detailsEmpty': 'No heartbeat task to show.',
        'heartbeat.deliveryCaveat': '“Delivered” only means the message entered the session inbox, not that the AI finished the turn. This phase does not verify model execution.',
        'delivery.none': 'No delivery record',
        'delivery.caveat': 'Delivered to the session; not proof that the AI finished the turn',
        'dream.note': 'From rhythm.json; this may be AI-generated content, not a statement by the user.',
        'mood.note': 'From the legacy rhythm.json; the subject is unconfirmed and it is not part of either new C ledger.',
        'sleep.window': 'Routine',
        'today.plan': 'Today’s small plan',
        'dates.count': '{count} total',
        'dates.upcoming': 'Next: ',
        'dates.noneUpcoming': 'No upcoming date',
        'source.none': 'No data source located',
        'source.readOnly': 'State snapshot',
        'source.lastRead': 'Last read',
        'source.workspace': 'DSH default workspace',
        'source.checkoutParent': 'Workspace containing this checkout',
        'source.environment': 'Set by environment',
        'source.configured': 'Saved data source',
        'source.title': 'Data source & setup',
        'source.subtitle': 'Choose an existing rhythm.json, import one, or create a minimal template. Every write needs your explicit confirmation here; no task is created or changed.',
        'source.currentTitle': 'Current data source',
        'source.currentNone': 'No data source has been selected or auto-discovered.',
        'source.pathLabel': 'Absolute file path',
        'source.pathPlaceholder': 'e.g. C:\\Users\\...\\workspace\\rhythm.json',
        'source.useExisting': 'Use existing file',
        'source.clear': 'Clear saved source',
        'source.savedHint': 'A saved source takes precedence over discovery and is stored in Soulheart’s own local settings, without changing rhythm.json.',
        'source.settingsInvalid': 'The Soulheart settings file is invalid, so its source is not being used. Check DSH_HOME/soulheart/config.json.',
        'source.resetSettings': 'Reset Soulheart settings',
        'source.settingsReset': 'Soulheart settings were reset; rhythm.json was not changed.',
        'source.newTitle': 'Create or import',
        'source.newHint': 'A new file is created only when the destination does not exist. Existing files are never overwritten; use “Use existing file” for those.',
        'source.createTemplate': 'Create minimal template',
        'source.templateHint': 'Minimal template: today’s date, initial routine 23:00–07:00, and last_speak as the current time. These are starting values, not your real routine.',
        'source.importHint': 'Pick a local .json file (≤ 1 MB). It is validated first, then written to the destination above.',
        'source.importButton': 'Import selected JSON file',
        'source.importSelected': '{name} selected ({size} bytes)',
        'source.migrationTitle': 'Schema migration',
        'source.migrationHint': 'Migration adds only the missing schema_version:1 and leaves all other fields unchanged. Preview first, then confirm; the previous file is backed up.',
        'source.previewMigration': 'Preview migration',
        'source.applyMigration': 'Apply migration',
        'source.migrationReady': 'Ready: will add schema_version:1 and preserve {count} unknown top-level field(s).',
        'source.migrationNotNeeded': 'schema_version is already present; nothing to migrate.',
        'source.migrationBlocked': 'This state cannot be migrated (read error or unsupported version).',
        'source.migrationApplied': 'Migration complete: backed up, written, and verified by reading back.',
        'source.backupsTitle': 'Backups & restore',
        'source.backupsHint': 'A backup is made before writes; restoring also backs up the current file first. Restore is an explicit user action.',
        'source.loadBackups': 'Load backups',
        'source.noBackups': 'No backups yet.',
        'source.restore': 'Restore this backup',
        'source.restored': 'Backup restored and verified by reading back.',
        'source.selected': 'Data source saved.',
        'source.created': 'Minimal template created and selected. Review its template values.',
        'source.imported': 'Imported and selected as the data source.',
        'source.cleared': 'Saved-source setting cleared; legacy discovery is used again.',
        'source.busy': 'Working…',
        'source.actionFailed': 'Action did not complete: {reason}',
        'error.confirmation-required': 'This action needs explicit confirmation.',
        'error.absolute-path-required': 'Enter an absolute file path.',
        'error.file-not-found': 'That file was not found.',
        'error.not-a-file': 'That path is not a file.',
        'error.unreadable': 'That file or directory could not be read.',
        'error.settings-write-failed': 'Soulheart could not save its data-source setting.',
        'error.target-exists': 'The destination already exists and will not be overwritten. Use “Use existing file” instead.',
        'error.invalid-json': 'That is not valid JSON.',
        'error.invalid-shape': 'Validation failed; check the field paths and issue codes.',
        'error.incompatible-version': 'schema_version is not a supported version.',
        'error.import-text-required': 'Choose a JSON file to import first.',
        'error.import-too-large': 'The selected file exceeds 1 MB.',
        'error.revision-required': 'Refresh the state and try again.',
        'error.revision-conflict': 'The file changed after this page read it; refresh before retrying.',
        'error.nothing-to-migrate': 'The file already has schema_version; no migration is needed.',
        'error.migration-blocked': 'This file cannot be migrated now.',
        'error.invalid-state': 'The state to write failed schema validation.',
        'error.verify-failed': 'Reading the file back after the write failed verification.',
        'error.no-source': 'There is no usable data source yet.',
        'error.invalid-backup-name': 'The backup name is invalid.',
        'error.backup-not-found': 'That backup was not found.',
        'error.read-failed': 'The backup list or file could not be read.',
        'error.backup-failed': 'Could not create a backup before writing.',
        'error.write-failed': 'Could not write the temporary file.',
        'error.rename-failed': 'Could not replace the file; the original was left in place.',
        'error.lock-timeout': 'Another Soulheart writer is working on this file; the wait timed out and no file was changed. Try again later.',
        'error.lock-failed': 'Could not acquire the cross-process write lock; no file was changed.',
        'error.settings-unreadable': 'The Soulheart settings file could not be read.',
        'error.settings-invalid': 'The Soulheart settings file is invalid.',
        'error.settings-update-failed': 'The Soulheart settings could not be updated.',
        'error.generic': 'The action did not complete.',
        'scope.title': 'What you can do now',
        'scope.one': 'Inspect real routine, heartbeat, C mood and A–H module status',
        'scope.two': 'Preview and confirm routine and mood changes, keeping reversible history',
        'scope.three': 'Respect Host-confirmed session and workspace isolation; unreadable state is unknown',
        'limits.title': 'Current boundaries',
        'limits.one': 'A internal heartbeat and C mood never wake an Agent, call a model or send messages',
        'limits.two': 'No real H memory, F diary body or G proactive messages',
        'limits.three': 'Agent-initiated writes need per-action Host approval; tools cannot confirm for themselves',
        'footnote': 'Viewing does not write · Writes need preview and confirmation with backups · Unreadable state is never shown as a default',
        'lastLoaded': 'Read at',
    'modules.title': 'A–I modules',
    'modules.subtitle': 'Capability stage comes from the shared manifest; enablement, authorization and runtime read current Host state. Unreadable state is shown as unknown, never as disabled.',
    'modules.connected': 'Implementation, enablement, authorization and runtime are four separate facts; this page never enables or authorizes a module.',
    'modules.overviewHelp': 'See the A–I modules page; implementation, enablement, authorization and runtime are shown separately.',
    'modules.limit': 'Read-only status page: no module-level enable, authorization or permission changes here.',
    'module.memory': 'Related to the long-term memory direction; see the module description for its current boundary.',
    'module.stageCounts': 'Implemented {implemented} · Partially implemented {partial} · Planned {planned} · Research {research}',
    'module.field.implementation': 'Implementation',
    'module.field.enablement': 'Enablement',
    'module.field.authorization': 'Authorization',
    'module.field.runtime': 'Runtime',
    'module.stage.planned': 'Planned',
    'module.stage.research': 'Research',
    'module.stage.partial': 'Partially implemented',
    'module.stage.implemented': 'Implemented',
    'module.stage.unknown': 'Unknown',
    'module.enable.not-exposed': 'No module-level switch is exposed',
    'module.enable.unknown': 'Unknown (unreadable)',
    'module.enable.c-agent-enabled': 'Agent self-state: enabled',
    'module.enable.c-agent-disabled': 'Agent self-state: disabled (default off)',
    'module.auth.unknown': 'Unknown (unreadable)',
    'module.auth.active': 'Currently authorized',
    'module.auth.paused': 'Authorized (paused)',
    'module.auth.revoked': 'Revoked',
    'module.auth.none': 'Not authorized (no authorization record)',
    'module.auth.per-action': 'Separate confirmation per action (no standing grant)',
    'module.auth.not-applicable': 'Not applicable (no separate authorization)',
    'module.run.unknown': 'Unknown (unreadable)',
    'module.run.running': 'Running',
    'module.run.paused': 'Paused',
    'module.run.off': 'Off',
    'module.run.attention': 'Needs attention',
    'module.run.not-applicable': 'Not applicable (no separate runtime)',
    'module.run.local-ready': 'Local ledgers readable',
    'module.run.empty': 'Not configured',
    'module.run.saved': 'Saved; awaiting host attachment',
    'module.run.attached': 'Attached; not yet verified as effective',
    'module.run.verified': 'Verified effective',
        'tab.start': 'Start',
        'tab.guide': 'Guide',
        'start.title': 'Get started with Soulheart',
        'start.subtitle': 'Check the current environment and real data state, then follow a clear next step.',
        'start.documentModeTitle': 'Document Mode in DSH (optional, no plugin required)',
        'start.documentModeHint': 'The native plugin is this project’s core; Document Mode is optional and has no permanent-maintenance promise. Give the complete prompt in docs/document-mode.md to your existing DSH assistant: state what you want, review the plan, then confirm. It configures through available host capabilities.',
        'start.documentModePromptLink': 'Open the complete configuration prompt',
        'start.documentModeAcceptanceLink': 'Dual-mode capabilities and acceptance criteria',
        'start.loading': 'Checking the environment and data state…',
        'start.noReadiness': 'The Host has not returned readiness information yet; refresh and try again.',
        'start.overallLabel': 'Readiness',
        'start.overall.ready': 'Ready to use',
        'start.overall.needs-setup': 'Setup needed',
        'start.overall.needs-attention': 'Needs attention',
        'start.overall.blocked': 'Not available in this environment',
        'start.nextLabel': 'Next step',
        'start.next.view-overview': 'Open Overview to see your real state.',
        'start.next.initialize-safe-default': 'Preview a safe default state, confirm its creation, and verify it by reading it back.',
        'start.next.choose-data-source': 'Open Data source to choose an existing file or explicitly enter a new file path.',
        'start.next.review-data-source': 'Data or settings need attention. Open Data source for details; the plugin will not rewrite existing files by itself.',
        'start.next.review-settings': 'The Soulheart settings file needs fixing. Open Data source for details, then try again.',
        'start.next.upgrade-node': 'Use Node.js 22 or newer, then reopen Soulheart.',
        'start.environmentTitle': 'Environment',
        'start.dataTitle': 'Data and modes',
        'start.nodeLabel': 'Node.js',
        'start.platformLabel': 'Platform',
        'start.dshLabel': 'DSH',
        'start.npmLabel': 'npm',
        'start.dataLabel': 'rhythm.json',
        'start.modesLabel': 'Available modes',
        'start.supported': 'Meets the minimum',
        'start.unsupported': 'Node.js 22+ required',
        'start.tested': 'Verified',
        'start.untested': 'Not yet verified (no compatibility claim)',
        'start.notDetected': 'Not detected',
        'start.npmOptional': 'Not detected (not required at runtime)',
    'start.dshMatches': 'Matches the plugin declaration',
    'start.dshMismatch': 'Does not match the plugin declaration',
    'start.dshInvalidManifest': 'The plugin manifest has an unreadable DSH requirement',
    'start.dshUnverified': 'Plugin loaded, but runtime version could not be read',
        'start.dshNotDetected': 'DSH not detected. Local file tools remain available.',
        'start.mode.plugin': 'DSH Plugin Mode',
        'start.mode.document': 'Local file tools (CLI)',
        'start.modeAvailable': 'Available',
        'start.modeUnavailable': 'Not available here',
        'start.warning.platform': 'This platform has not been verified; no compatibility claim is made.',
        'start.initializePreview': 'Safe default state',
        'start.initializePath': 'Will create:',
        'start.initializeExplain': 'Writes the minimal schema_version:1 state (default quiet hours 23:00–07:00) and selects it as the data source. Existing files are never overwritten; it is read back and verified afterwards.',
        'start.prepareInitialize': 'Preview a safe default',
        'start.confirmInitialize': 'Confirm safe default creation',
        'start.cancel': 'Cancel',
        'start.initialized': 'The safe default state was created and verified by reading it back.',
        'start.openOverview': 'Open Overview',
        'start.openSource': 'Open Data source',
        'start.sourceNone': 'No data source selected',
        'start.agentTitle': 'You can also ask the Agent directly',
        'start.agentReadyHint': 'Describe the change in chat; no terminal or JSON editing needed:',
        'start.agentNeedsSetupHint': 'Say this to the Agent in chat to get started:',
        'start.agentReadyExample1': 'Change my quiet hours to 22:15–07:00, and show me the preview first.',
        'start.agentReadyExample2': 'Please undo the last quiet-hours change.',
        'start.agentNeedsSetupExample': 'Please check Soulheart, preview a safe default initialization, and ask me before writing.',
        'start.agentSafety': 'The Agent reads state or builds a preview first. DSH shows an approval request before any write. You can decline, and nothing is changed.',
        'start.agentScope': 'Currently available in chat: safe-default initialization, routine and internal heartbeat, daily plans, and C mood previews/writes for user self-reports and the Agent’s own events. Other customization is still in development. If Agent changes are auto-rejected, check whether this DSH session approval policy is “Never ask”; it needs to allow your per-action confirmation.',
        'start.agentReadyExample3': 'Set today\'s plan to “tidy my notes” and keep only “write the weekly report” and “take a walk” as pending items.',
        'start.changeTitle': 'Recent Agent changes',
        'start.changeEmpty': 'No Agent changes yet. The examples above preview first and write only after confirmation.',
        'start.changeInitialize': 'Safe default initialization',
        'start.changeSchedule': 'Quiet-hours change',
        'start.changeDaily': 'Daily plan change',
        'start.changeStatusPreviewed': 'Awaiting confirmation',
        'start.changeStatusApplied': 'Applied',
        'start.changeStatusUndone': 'Undone',
        'start.changeStatusPartial': 'Undo partially failed',
        'start.changeStatusExpired': 'Preview expired',
        'start.changeUndo': 'Undo this change',
        'start.changeUndoConfirm': 'Undo this change? It will check again that no other operation changed the file.',
        'start.changeUndoConfirmYes': 'Confirm undo',
        'start.changeUndoCancel': 'Cancel',
        'start.changeUndoDone': 'The change was undone.',
        'start.changeUndoFailed': 'Undo did not complete: {reason}',
    'start.historyWarning': 'The recent-change history could not be saved to disk. The change itself succeeded, but it may not be undoable after a restart. Check write access to the DSH settings directory.',
    'start.historyActionWarning': 'The latest history operation did not finish; some files may already have changed. Review the per-domain result above, fix the cause, then retry.',
    'start.historyCorrupt': 'This domain’s recent-change history file is damaged, has an unsupported version, or cannot be read. To avoid silently overwriting it, this domain will not persist new history. The main state change itself is unaffected. Back up and repair the history file, then restart.',
    'start.historyEpochBroken': 'The recent-change history clear-epoch marker is damaged or unreadable, so it is not possible to tell which history records are still trustworthy. This domain’s history files have not been changed, and its epoch will not be reinitialised automatically. Back up the matching *-plan-history.json file and .clear-epoch.json marker, then have someone with access inspect and restore the marker.',
    'start.historyResetIncomplete': 'The previous quarantine reset for this domain did not finish: the original history is still preserved in the original file or a verified quarantine copy, and this domain is locked until the reset completes. Confirm “Quarantine damaged history” again to finish recovery; do not delete .reset-pending.json or replace the original file.',
    'start.historyResetPendingInvalid': 'The pending-recovery file for this domain is damaged or has invalid fields, so it is not possible to verify which preserved original or quarantine copy is correct. This operation changed no files in this domain. Keep the original file, .reset-pending.json and .corrupt-* copies, inspect their source before acting, and do not delete, overwrite or blindly retry.',
    'start.historyResetNeedsInspection': 'This operation needs manual inspection: {reason}. Domains changed: {changed}; domains not attempted: {notAttempted}. Keep every original file, .reset-pending.json and .corrupt-* copy; inspect their source before acting, and do not overwrite or blindly retry.',
    'start.historyDomainSetup': 'Initialization settings',
    'start.historyDomainSchedule': 'Quiet-hours change',
    'start.historyDomainDaily': 'Daily plan change',
    'start.historyPartialFailed': 'The operation only partially completed. Domains changed: {changed}; domains not attempted: {notAttempted}; failure: {reason}. Changes already made were not rolled back. Inspect the affected history files, then repeat the same operation; every domain is preflighted again.',
    'start.historyPreflightFailed': 'The operation did not start: {reason}. Preflight failed, so this operation changed no history files in any domain. Fix the marker or damaged file and try again.',
    'start.historyExecuteFailedNoChange': 'The operation did not complete and changed no history files: {reason}. Fix the cause and try again.',
    'start.historyRefreshAfterSuccess': 'The operation completed, but refreshing the view then failed: {reason}. The shown operation result is still valid; refresh manually and do not repeat the operation.',
    'start.historyRefreshAfterFailure': 'Refreshing the view also failed: {reason}. The operation result above is still valid; refresh manually and do not repeat the operation.',
    'start.historyReset': 'Quarantine damaged history and restart history',
    'start.historyResetConfirm': 'The damaged history file will first be renamed into the same directory as .corrupt-… and verified, then the clear epoch advances and the current history is cleared. If rename or verification fails, the original stays preserved and an “incomplete quarantine” warning appears; confirm again to continue. Your rhythm.json state data is not changed. For each history type, only the newest 5 damaged copies are kept; older copies are permanently deleted.',
    'start.historyResetConfirmYes': 'Quarantine damaged history',
    'start.historyResetCancel': 'Cancel',
    'start.historyResetDone': 'The damaged history file was renamed into the same directory; new changes can be written to history again.',
    'start.historyResetFailed': 'Could not quarantine history: {reason}',
    'start.historyClear': 'Clear saved change history',
    'start.historyClearConfirm': 'This permanently deletes saved records from the setup / schedule / daily plan-history files in the settings directory. The current state data and automatic backups are unaffected; old changes can no longer be undone from the Dashboard.',
    'start.historyClearConfirmYes': 'Clear saved history',
    'start.historyClearCancel': 'Cancel',
    'start.historyClearDone': 'Saved change history was cleared. Current state data is unchanged.',
    'start.historyClearFailed': 'Could not clear history: {reason}',
    'tab.routine': 'Routine',
        'tab.mood': 'Mood',
        'tab.diary': 'F diary',
        'tab.autonomy': 'Autonomy',
        'tab.life': 'Life',
        'tab.continuity': 'Continuity',
        'tab.g': 'G proactive',
        'tab.h': 'H memory',
    'tab.j': 'J knowledge',
    'card.jKnowledge': 'J knowledge',
    'console.card.j-knowledge.desc': 'Local knowledge sources, learning directions and latest learning status; no source text by default.',
    'mood.title': 'C — mood and change',
    'mood.subtitle': 'The user self-report ledger and the Agent’s own simulated state are separate and workspace-bound. Previews do not write; apply rechecks the revision.',
    'mood.loading': 'Reading the C mood ledgers…',
    'mood.failed': 'The action did not complete: {code}',
    'mood.applied': 'Applied and read back from disk.',
    'mood.workspace': 'Workspace (ledger binding)',
    'mood.workspaceHint': 'Each workspace can access only its own ledgers; switching workspace is an explicit action.',
    'mood.noWorkspace': 'No available workspace; ledger access is closed by default.',
    'mood.refresh': 'Read again',
    'mood.legacyTitle': 'Legacy rhythm.json.mood · subject unconfirmed',
    'mood.legacyBody': 'The old value is kept as-is. It is not part of the new history and is not assigned to the user or the Agent.',
    'mood.legacyNone': 'No legacy value',
    'mood.userTitle': 'User self-report',
    'mood.userSubtitle': 'Only self_report is written. Observation and inference are reserved and never generated automatically.',
    'mood.userEmpty': 'No user self-report records yet.',
    'mood.add': 'Add self-report',
    'mood.previewAdd': 'Preview add',
    'mood.previewCorrect': 'Preview correction',
    'mood.saveCorrect': 'Correct this record',
    'mood.undo': 'Undo last change',
    'mood.delete': 'Delete (reversible)',
    'mood.purge': 'Permanently delete…',
    'mood.cancelEdit': 'Cancel editing',
    'mood.recordDeleted': 'Deleted (reversible)',
    'mood.rev': 'Revision {n}',
    'mood.occurredDate': 'Occurred date (YYYY-MM-DD)',
    'mood.occurredTime': 'Occurred time (HH:mm, optional)',
    'mood.timeZone': 'Time zone (IANA)',
    'mood.text': 'Words',
    'mood.reason': 'Reason the user explicitly gave (optional)',
    'mood.channel': 'Source: {kind} / {channel}',
    'mood.recordedAt': 'Recorded {time}',
    'mood.previewTitle': 'Confirm the change to apply',
    'mood.confirmApply': 'Apply change',
    'mood.confirmPurge': 'Permanently delete (irreversible)',
    'mood.cancelPreview': 'Cancel preview',
    'mood.hardDeleteWarning': 'Permanent deletion removes this record and all its revisions. Automatic backups and previously exported copies may still contain it. This cannot be undone.',
    'mood.agentTitle': 'Agent’s own simulated state',
    'mood.agentSubtitle': 'Off by default; derived only from the Agent’s own event appraisals, settings and time. It does not take input from the user ledger.',
    'mood.agentOff': 'Disabled',
        'mood.agentUnreadable': 'The Agent mood ledger is unreadable ({status}).',
        'mood.userUnreadable': 'The user mood ledger is unreadable ({status}).',
        'mood.userUnreadableHint': 'Until the user ledger is repaired, user self-reports and add, correct, delete or preview controls are not shown; the Agent ledger is unaffected.',
    'mood.agentEnableUnknown': 'Enablement: unknown (unreadable). Until the ledger is repaired, derived state and enable, disable, reset or settings controls are unavailable.',
    'mood.agentOn': 'Enabled',
    'mood.agentEnable': 'Enable (preview)',
    'mood.agentDisable': 'Disable (preview)',
    'mood.agentReset': 'Reset to baseline (preview)',
    'mood.agentSim': 'Simulated internal state — not a real human emotion and not evidence about the user.',
    'mood.baseline': 'Baseline',
    'mood.current': 'Current derived state',
    'mood.evaluatedAt': 'Evaluated at {time}',
    'mood.contributions': 'Active contributions (event × decay)',
    'mood.noContrib': 'No active event contributions now.',
    'mood.events': 'Agent-owned events',
    'mood.noEvents': 'No Agent-owned events yet.',
    'mood.eventVoid': 'Void event',
    'mood.eventRestore': 'Restore event',
    'mood.eventMeta': 'Event {id} · {status} · revision {rev}',
    'mood.settingsTitle': 'Customize baseline / intensity / half-life',
    'mood.valence': 'Valence',
    'mood.energy': 'Energy',
    'mood.tension': 'Tension',
    'mood.impactScale': 'Impact scale (0–3)',
    'mood.halfLife': 'Recovery half-life (minutes)',
    'mood.previewSettings': 'Preview settings',
    'mood.agentEventNote': 'Only the enabled Agent tool can record Agent events; this dashboard can view, void or restore them.',
    'routine.title': 'A — routine configuration',
    'routine.subtitle': 'The independent A configuration is the only effective source. This page only previews, confirms and undoes the routine; the heartbeat is off and saving does not grant scheduling authority.',
    'routine.loading': 'Reading the A routine configuration…',
    'routine.unavailable': 'This snapshot has no A routine data. Refresh.',
    'routine.statusLabel': 'A configuration status',
    'routine.status.missing': 'Not configured',
    'routine.status.valid': 'Saved',
    'routine.status.invalid': 'Invalid format',
    'routine.status.unreadable': 'Unreadable',
    'routine.crossDay': 'crosses midnight',
    'routine.sameDay': 'same day',
    'routine.savedIntro': 'Current A config: sleep {sleep} → wake {wake} ({cross}), time zone {zone}.',
    'routine.noConfig': 'There is no independent A routine yet. Use the natural-language preview or the fields below. Until an A config exists, legacy rhythm.json is not treated as the effective routine.',
    'routine.invalidConfig': 'The A routine config is invalid: {reason}. It was not replaced with defaults or overwritten; back it up and inspect it first.',
    'routine.unreadableConfig': 'The A routine config cannot be read: {reason}. No substitute data is shown.',
    'routine.heartbeatOff': 'A2 heartbeat activation is off by default. Saving is configuration-only: it grants no continuous scheduling authority and creates/modifies no DSH task. Existing host heartbeat tasks are managed by the original feature; the read-only observation is shown below.',
    'routine.observedHeartbeat': 'Existing host heartbeat observation: status {status}, {count} task(s) (read-only; not enabled by A2).',
    'routine.historyWarning': 'A routine change history is damaged or incomplete: {reason}. History may be incomplete or not survive restart; the current config readback is independent. Keep a backup and inspect the file.',
    'routine.forecastTitle': 'Read-only forecast for the current A configuration',
    'routine.forecastDate': 'Local date: {date}',
    'routine.now': 'Now: {time} (local)',
    'routine.phaseSleep': 'Planned state: inside the sleep window (quiet)',
    'routine.phaseAwake': 'Planned state: awake',
    'routine.nextBoundary': 'Next state boundary: {time} → {target}',
    'routine.targetSleep': 'enter planned sleep window',
    'routine.targetAwake': 'leave planned sleep window',
    'routine.nextHeartbeat': 'Next expected heartbeat: {time}',
    'routine.heartbeatReason': 'Reason: {reason}; skipped {skipped} candidates inside sleep windows, no catch-up.',
    'routine.reason.sleep-window-skip': 'skipped sleep windows',
    'routine.reason.next-cycle': 'next cycle',
    'routine.windowsTitle': 'Effective windows (current snapshot, read-only)',
    'routine.window.profile': 'regular',
    'routine.window.override': 'temporary',
    'routine.windowLine': '{source}: {start} → {end}',
    'routine.overridesTitle': 'Temporary overrides',
    'routine.noOverrides': 'No temporary overrides.',
    'routine.overrideLine': '{start} → {end} (replaces the window starting {date})',
    'routine.newPreviewTitle': 'Preview a new routine',
    'routine.zoneLabel': 'Time zone (IANA, explicit)',
    'routine.zoneHint': 'For example Asia/Shanghai. Legacy rhythm.json has no time zone field, so choose it here explicitly for migration too.',
    'routine.nlTitle': 'Natural language',
    'routine.nlLabel': 'Describe it in one sentence (preview only; not saved yet)',
    'routine.nlPlaceholder': 'For example: after today sleep at 23:00, wake at 07:00, and tonight temporarily change it to 01:00–09:00',
    'routine.fillExample': 'Fill example',
    'routine.previewNL': 'Preview this sentence',
    'routine.manualTitle': 'Edit fields directly (preview only as well)',
    'routine.sleepLabel': 'Sleep (HH:mm)',
    'routine.wakeLabel': 'Wake (HH:mm)',
    'routine.intervalLabel': 'Preview interval (minutes)',
    'routine.anchorLabel': 'Preview anchor (local HH:mm)',
    'routine.anchorNote': 'The preview anchor and interval only show an expected heartbeat. They are not an activation anchor and grant no scheduling authority.',
    'routine.previewManual': 'Preview field changes',
    'routine.migrationTitle': 'Read-only legacy rhythm.json migration',
    'routine.migrationAvailable': 'Legacy rhythm.json is readable: {sleep} → {wake} (date {date}). Migration previews first; the old file is never modified, and migration can be undone.',
    'routine.migrationUnavailable': 'Legacy rhythm.json is unreadable or incomplete right now ({status}); migration is unavailable.',
    'routine.migrationPreview': 'Preview migration from legacy rhythm.json',
    'routine.migrationNeedsNoConfig': 'An A configuration already exists; legacy migration is only available while no A config exists.',
    'routine.previewTitle': 'Preview (not saved yet)',
    'routine.previewSource': 'Source: {source}',
    'routine.source.structured': 'field edit',
    'routine.source.natural-language': 'natural language',
    'routine.source.legacy-rhythm': 'legacy rhythm migration',
    'routine.previewTimezone': 'Time zone: {zone} ({offset})',
    'routine.previewRegular': 'Regular routine: sleep {sleep} → wake {wake} ({cross})',
    'routine.previewOverrides': 'Temporary windows: {list}',
    'routine.previewNoOverride': 'none',
    'routine.previewPhase': 'Planned state: {phase}',
    'routine.previewNextBoundary': 'Next boundary: {time}',
    'routine.previewNextHeartbeat': 'Next expected heartbeat: {time}',
    'routine.previewSkipped': '{n} candidates skipped inside sleep windows; no catch-up.',
    'routine.previewReady': 'Preview ready; not saved yet.',
    'routine.previewInvalidated': 'Input changed; the previous preview is no longer valid. Preview again before saving.',
    'routine.previewAnchorLine': 'Preview period: every {interval} minutes; preview anchor: {anchor}; preview reference: {reference} (local)',
    'routine.refreshed': 'Current snapshot re-read.',
    'routine.confirmSave': 'Confirm and save A config',
    'routine.cancelPreview': 'Cancel preview',
    'routine.saved': 'A routine saved and readable after restart. Saving grants no scheduling authority; the heartbeat stays off.',
    'routine.cancelled': 'Preview cancelled; neither the A config nor rhythm.json changed, and no task or message was created.',
    'routine.refresh': 'Refresh readback',
    'routine.refreshFailed': 'Refresh failed: {reason}. Refresh manually and do not blindly repeat the operation.',
    'routine.applyFailed': 'Could not save A config: {reason}',
    'routine.cancelFailed': 'Could not cancel preview: {reason}',
    'routine.historyTitle': 'A config changes (undo in Dashboard)',
    'routine.historyEmpty': 'No A config changes yet.',
    'routine.planSummary': 'regular {sleep} → {wake}, time zone {zone}, {n} temporary overrides',
    'routine.status.applied': 'Saved',
    'routine.status.undone': 'Undone',
    'routine.status.previewed': 'Previewed',
    'routine.undo': 'Undo this change',
    'routine.confirmUndo': 'Confirm undo',
    'routine.undoNote': 'Undo restores only the independent A config. It never modifies rhythm.json and never grants or recreates scheduling authority. It only runs while the current A config is still the exact revision created by this change.',
    'routine.undone': 'Undone; the A config is back to its previous state. rhythm.json is unchanged and the heartbeat is still off.',
    'routine.undoFailed': 'Could not undo: {reason}',
    'routine.errorEmpty': 'Enter a routine sentence first.',
    'routine.errorEqual': 'Sleep and wake time are the same; nothing was saved and the previous config is unchanged.',
    'routine.errorZone': 'Invalid time zone; use an IANA zone such as Asia/Shanghai.',
    'routine.errorTime': 'Time format must be HH:mm (00:00–23:59).',
    'routine.errorExpired': 'The preview expired; the config is unchanged. Preview again.',
    'routine.errorStale': 'The A config changed since the preview; this operation did not run to protect the current contents. Preview or refresh again.',
    'routine.errorGap': 'A temporary local time does not exist across the DST gap; choose the time again.',
    'routine.errorAmbiguous': 'A temporary local time occurs twice in the DST repeated hour; the current A2 interface does not offer an offset picker. Choose a non-repeated local time and preview again.',
    'routine.errorOverlap': 'The configured regular/temporary windows overlap a neighbouring window; nothing was saved. Adjust the temporary window.',
    'routine.errorMissing': 'There is no current A config yet, so a single temporary override cannot be applied. Also give regular sleep and wake times.',
    'routine.errorLegacy': 'No usable legacy rhythm.json sleep/wake data is currently available.',
    'routine.errorExists': 'An A config already exists; use the normal preview to change it. Migration is only for an unconfigured A routine.',
    'routine.errorWrite': 'The write did not succeed or failed readback; the previous config may be intact. Inspect the current readback and backup.',
    'routine.errorSearchLimited': 'No expected heartbeat could be shown within 32 local days; the preview was not saved.',
    'routine.errorGeneric': 'The operation did not succeed: {reason}.',
    'routine.aheart.title': 'A heartbeat (formal entry)',
    'routine.aheart.subtitle': 'Saving a routine grants nothing. After separate confirmation, the Soulheart Host timer creates internal rhythm events; it sends no message, wakes no Agent and creates no DSH schedule task.',
    'routine.aheart.state.off': 'Off',
    'routine.aheart.state.active': 'Running',
    'routine.aheart.state.paused': 'Paused',
    'routine.aheart.state.needs-attention': 'Needs attention',
    'routine.aheart.stateLine': 'State: {state}. {reason}',
    'routine.aheart.reason.not-authorized': 'Not authorized yet.',
    'routine.aheart.reason.authorization-paused': 'Paused; it can be resumed.',
    'routine.aheart.reason.configuration-changed': 'The configuration changed; the old authorization was paused and needs fresh confirmation.',
    'routine.aheart.reason.routine-config-unavailable': 'The routine configuration is unavailable; the heartbeat stays stopped.',
    'routine.aheart.reason.routine-config-missing': 'No routine is configured yet, so the heartbeat cannot be authorized.',
    'routine.aheart.reason.routine-config-invalid': 'The routine configuration is invalid; the heartbeat stays stopped.',
    'routine.aheart.reason.routine-config-unreadable': 'The routine configuration cannot be read; the heartbeat stays stopped.',
    'routine.aheart.reason.authorization-revoked': 'The authorization was cancelled or revoked. Confirm again to enable it.',
    'routine.aheart.reason.activation-not-registered': 'The authorization is not registered with the Host; the heartbeat stays stopped.',
    'routine.aheart.reason.activation-registration-mismatch': 'The Host registration and ledger disagree; the heartbeat stays stopped.',
    'routine.aheart.reason.activation-state-mismatch': 'The Host and ledger authorization states disagree; the heartbeat stays stopped.',
    'routine.aheart.reason.session-missing': 'The bound session no longer exists; the heartbeat is paused.',
    'routine.aheart.reason.session-check-failed': 'The bound session could not be verified; the heartbeat is paused.',
    'routine.aheart.reason.session-unavailable': 'The bound session is currently unavailable; the heartbeat is paused.',
    'routine.aheart.reason.session-validator-unavailable': 'The Host provides no session verification; the heartbeat stays stopped.',
    'routine.aheart.reason.session-store-unavailable': 'The Host session store is unavailable; the heartbeat stays stopped.',
    'routine.aheart.reason.timer-not-armed': 'The timer is not ready; refresh or enable again.',
    'routine.aheart.reason.timer-unavailable': 'The Host provides no usable timer; the heartbeat stays stopped.',
    'routine.aheart.reason.timer-schedule-failed': 'The next timer could not be arranged; the heartbeat stays stopped.',
    'routine.aheart.reason.timer-arm-failed': 'The timer could not be started; the heartbeat is paused.',
    'routine.aheart.reason.ledger-invalid': 'The heartbeat ledger is invalid; the heartbeat stays stopped. Keep a backup and inspect it.',
    'routine.aheart.reason.host-authorization-without-ledger': 'The Host still has an authorization record but the heartbeat ledger is missing; confirm cancellation first.',
    'routine.aheart.reason.host-authorization-check-failed': 'The Host authorization records could not be verified; the heartbeat stays stopped.',
    'routine.aheart.reason.host-authorization-revoke-failed': 'The Host authorization record could not be revoked; the heartbeat stays stopped.',
    'routine.aheart.reason.session-check-mismatch': 'The session check does not match the current authorization; the heartbeat stays stopped.',
    'routine.aheart.reason.generic': 'Reason: {reason}.',
    'routine.aheart.configScope': 'Configuration scope: {zone}, {sleep} → {wake}',
    'routine.aheart.sessionLabel': 'Bound session (from the Host session list)',
    'routine.aheart.intervalLabel': 'Heartbeat interval (minutes, 1–1440)',
    'routine.aheart.sessionHint': 'The Host supplies the session id as read-only metadata; message content is never read here.',
    'routine.aheart.noSessions': 'The Host currently lists no usable session, so authorization is unavailable.',
    'routine.aheart.sessionOption': '{id} ({kind})',
    'routine.aheart.sessionLive': 'live',
    'routine.aheart.sessionPersisted': 'persisted',
    'routine.aheart.sessionUnknown': 'availability unknown',
    'routine.aheart.authorize': 'Review authorization',
    'routine.aheart.confirmAuthorize': 'Confirm authorization',
    'routine.aheart.confirmCancel': 'Confirm',
    'routine.aheart.back': 'Back',
    'routine.aheart.authorizeExplain': 'Allow Soulheart to create one internal rhythm event for session {session} every {interval} minutes under the saved routine. It is valid only while the config revision, bound session and authorization version still match; a config change or lost session pauses it and asks for fresh confirmation. Pause or cancel at any time; cancel first revokes authorization, then clears the timer. It never sends a message, wakes an Agent, calls a model or creates a DSH schedule task.',
    'routine.aheart.pause': 'Pause heartbeat',
    'routine.aheart.resume': 'Resume heartbeat',
    'routine.aheart.cancelAuthorization': 'Cancel authorization',
    'routine.aheart.cancelExplain': 'Cancelling first revokes the authorization, then clears the timer; the saved routine remains. A revoked authorization cannot be restored; enabling again needs fresh confirmation.',
    'routine.aheart.authorization': 'Current authorization: session {session} · every {interval} minutes · version {version} · config revision {revision}',
    'routine.aheart.nextDue': 'Next formal plan: {time}',
    'routine.aheart.noNextDue': 'Next formal plan: none (not running or needs attention).',
    'routine.aheart.lastResultTitle': 'Latest result',
    'routine.aheart.noResult': 'No heartbeat result yet.',
    'routine.aheart.resultLine': '{time} · {outcome} · {reason}',
    'routine.aheart.outcome.internal-event-accepted': 'Internal event accepted',
    'routine.aheart.outcome.blocked': 'Blocked',
    'routine.aheart.outcome.missed': 'Expired and skipped',
    'routine.aheart.reason.allowed': 'allowed',
    'routine.aheart.reason.overdue': 'overdue',
    'routine.aheart.reason.quiet-window': 'quiet window',
    'routine.aheart.reason.stale-callback': 'stale authorization callback',
    'routine.aheart.reason.config-changed': 'config changed',
    'routine.aheart.reason.session-mismatch': 'session mismatch',
    'routine.aheart.reasonCode': 'Reason: {reason}',
    'routine.aheart.cleanupError': 'Timer cleanup failed: {error}. The authorization state is shown separately; do not treat cleanup as complete.',
    'routine.aheart.savedNote': 'Saving the routine changes configuration only; the heartbeat needs separate confirmation.',
    'routine.aheart.unsupported': 'Heartbeat state is unavailable.',
    'routine.aheart.error': 'Heartbeat action did not succeed: {reason}.',
    'routine.aheart.authorized': 'The A internal heartbeat was authorized and started; use the refreshed formal plan below.',
    'routine.aheart.pausedMsg': 'The A internal heartbeat was paused; the saved routine remains.',
    'routine.aheart.resumedMsg': 'The A internal heartbeat resumed; the next legal period was recalculated without catch-up.',
    'routine.aheart.cancelledMsg': 'The A heartbeat authorization was cancelled; the saved routine remains.',
    'routine.aheart.intervalInvalid': 'The heartbeat interval must be an integer from 1 to 1440 minutes.',
    'routine.aheart.previewImpact': 'Saving this preview or undoing a routine change alters the config revision; the existing A heartbeat authorization will pause and need fresh confirmation. A new plan is never enabled automatically.',
    'routine.aheart.dynamic.title': 'Dynamic heartbeat (wish plan)',
    'routine.aheart.dynamic.subtitle': 'Preview → save → separate authorization are three steps. Preview never reads C state, writes a file or starts a timer; saving is not enabling. The manual form and Agent conversation share this same plan.',
    'routine.aheart.dynamic.formTitle': 'Enter the rhythm manually',
    'routine.aheart.dynamic.baseLabel': 'Base cadence (minutes, 1–1440)',
    'routine.aheart.dynamic.minLabel': 'Minimum interval (minutes)',
    'routine.aheart.dynamic.maxLabel': 'Maximum interval (minutes)',
    'routine.aheart.dynamic.randomLabel': 'Bounded random ± (minutes)',
    'routine.aheart.dynamic.routineLabel': 'Routine offset (minutes, may be negative)',
    'routine.aheart.dynamic.personaLabel': 'I structured-rule offset (minutes, may be negative)',
    'routine.aheart.dynamic.stateEnable': 'Allow adjustment from this workspace’s enabled C Agent energy',
    'routine.aheart.dynamic.stateDirection': 'When energy is above baseline',
    'routine.aheart.dynamic.stateEarlier': 'Earlier (shorter interval)',
    'routine.aheart.dynamic.stateLater': 'Later (longer interval)',
    'routine.aheart.dynamic.stateMaxLabel': 'Maximum state offset (minutes)',
    'routine.aheart.dynamic.sleepPauseLabel': 'Do not trigger during the quiet window; defer until awake',
    'routine.aheart.dynamic.preview': 'Preview dynamic plan (does not save)',
    'routine.aheart.dynamic.previewTitle': 'Dynamic plan preview',
    'routine.aheart.dynamic.previewMeta': 'Time zone {zone} · fastest {fastest} min · slowest {slowest} min; preview valid until {expires}.',
    'routine.aheart.dynamic.previewBound': 'Attainable wait: {min}–{max} min · allowed window {sleep}–{wake} · {sleepText}',
    'routine.aheart.dynamic.sleepOn': 'quiet-window deferral on',
    'routine.aheart.dynamic.sleepOff': 'quiet-window deferral off',
    'routine.aheart.dynamic.original': 'Previously saved plan: {summary}',
    'routine.aheart.dynamic.proposed': 'Proposed plan: {summary}',
    'routine.aheart.dynamic.noOriginal': 'There is no saved dynamic plan yet.',
    'routine.aheart.dynamic.previewAt': 'Neutral-random simulation: next {time}, {delay} min (base {base} + routine {routine} + state {state} + I {persona} + random {random}).',
    'routine.aheart.dynamic.previewDeferred': 'The candidate {from} fell in the quiet window and moved to {to}.',
    'routine.aheart.dynamic.sourceCOn': 'C Agent energy: read only at schedule computation after enabling; never read in preview.',
    'routine.aheart.dynamic.sourceCOff': 'C Agent energy: currently off, not read.',
    'routine.aheart.dynamic.sourceI': 'I structured number: {value} min (explicit confirmed integer only; never guessed from persona prose).',
    'routine.aheart.dynamic.sourceRoutine': 'Routine offset: {value} min (explicit confirmed constant).',
    'routine.aheart.dynamic.sourceMissing': 'When C is missing or unreadable: state offset becomes 0; all other rules still apply.',
    'routine.aheart.dynamic.oneShotTitle': 'One-time adjustment (accept once)',
    'routine.aheart.dynamic.oneShotSubtitle': 'Available only while a dynamic heartbeat is authorized and active. Propose one bounded offset; you can change the offset/validity and preview again, reject, or close an accepted unused adjustment; accept once. It applies once when the next dynamic period is newly computed, then expires after use or at its deadline. It never changes the saved plan or preferences.',
    'routine.aheart.dynamic.oneShotDeltaLabel': 'One-time offset (minutes; positive = slower, negative = earlier)',
    'routine.aheart.dynamic.oneShotExpiryLabel': 'Valid for (minutes from now)',
    'routine.aheart.dynamic.oneShotPreview': 'Preview one-time adjustment (does not write)',
    'routine.aheart.dynamic.oneShotPreviewTitle': 'One-time adjustment proposal',
    'routine.aheart.dynamic.oneShotProposal': 'Offset {delta} min; if accepted, it expires unused after {expires}; it applies at most once when the next dynamic period is newly computed.',
    'routine.aheart.dynamic.oneShotAccept': 'Accept once',
    'routine.aheart.dynamic.oneShotReject': 'Reject',
    'routine.aheart.dynamic.oneShotAccepted': 'One-time adjustment accepted; it applies once on the next newly computed dynamic period and does not change the saved plan.',
    'routine.aheart.dynamic.oneShotRejected': 'One-time adjustment proposal rejected.',
    'routine.aheart.dynamic.oneShotClose': 'Close this adjustment',
    'routine.aheart.dynamic.oneShotClosed': 'Closed this unused one-time adjustment; the saved plan is unchanged, and a used adjustment is not refunded.',
    'routine.aheart.dynamic.oneShotPending': 'Accepted one-time adjustment: offset {delta} min; expires unused after {expires}.',
    'routine.aheart.dynamic.oneShotLast': 'Last one-time adjustment: {outcome} ({delta} min)',
    'routine.aheart.dynamic.oneShotOutcome.used': 'used once',
    'routine.aheart.dynamic.oneShotOutcome.expired': 'expired unused',
    'routine.aheart.dynamic.oneShotOutcome.superseded': 'discarded by an authorization/plan change',
    'routine.aheart.dynamic.oneShotOutcome.superseded-on-authorization': 'discarded by reauthorization',
    'routine.aheart.dynamic.oneShotOutcome.superseded-by-fixed': 'discarded when fixed mode replaced it',
    'routine.aheart.dynamic.oneShotOutcome.cancelled': 'discarded on cancellation',
    'routine.aheart.dynamic.oneShotOutcome.closed': 'closed by user',
    'routine.aheart.dynamic.save': 'Save plan (not enabled)',
    'routine.aheart.dynamic.saved': 'Dynamic plan saved; it is not authorized yet and any running heartbeat is unchanged.',
    'routine.aheart.dynamic.noPlan': 'There is no saved dynamic plan yet.',
    'routine.aheart.dynamic.savedStatus': 'Saved plan (revision {revision}): base {base} min, range {min}–{max}; random ±{random}; routine offset {routine}; I offset {persona}; {state}.',
    'routine.aheart.dynamic.proposedStatus': 'Proposed plan (revision {revision}): base {base} min, range {min}–{max}; random ±{random}; routine offset {routine}; I offset {persona}; {state}.',
    'routine.aheart.dynamic.stateOff': 'C state rule off',
    'routine.aheart.dynamic.stateOn': 'C state rule: {direction}, up to {max} min',
    'routine.aheart.dynamic.authorizedPlan': 'Authorized running snapshot (plan revision {revision}): {summary}',
    'routine.aheart.dynamic.savedNotRunning': 'A saved plan that is not authorized does not run; an older authorized task continues on its own snapshot.',
    'routine.aheart.dynamic.runningMatches': 'The authorized snapshot matches the saved plan.',
    'routine.aheart.dynamic.authorize': 'Authorize the saved plan',
    'routine.aheart.dynamic.authorizeExplain': 'This revokes any live fixed or dynamic heartbeat authorization and enables the saved dynamic plan (revision {revision}) for session {session}. Exactly one task remains; a failed handoff rolls back or pauses safely. It never sends a message, wakes an Agent, calls a model or creates a DSH schedule task.',
    'routine.aheart.dynamic.confirmAuthorize': 'Confirm separate authorization',
    'routine.aheart.dynamic.authorizedMsg': 'Dynamic heartbeat authorized; the next due time and reasons were refreshed.',
    'routine.aheart.dynamic.authorization': 'Dynamic authorization: session {session} · plan revision {revision} · strategy {strategy}',
    'routine.aheart.dynamic.lastSchedule': 'Persisted period: {time} · {delay} min',
    'routine.aheart.dynamic.breakdown': 'Calculation: base {base} + routine {routine} + state {state} + I {persona} + random {random} → {delay} min (clamp {min}–{max})',
    'routine.aheart.dynamic.reasonLine': 'Reason codes: state {state} · random {random} · clamp {clamp} · sleep {sleep}',
    'routine.aheart.dynamic.deferredLine': 'Quiet deferral: candidate {from} → {to}',
    'routine.aheart.dynamic.undo': 'Restore previous saved plan (no authorization)',
    'routine.aheart.dynamic.undone': 'The previous saved plan was restored; no revoked authorization was revived and no timer was started.',
    'routine.aheart.dynamic.switchFixedHint': 'To return to a fixed heartbeat: pause and cancel this dynamic authorization first, then authorize fixed again below. An old revoked authorization never revives automatically.',
    'routine.aheart.dynamic.error': 'Dynamic heartbeat operation failed: {reason}',
        'request.error': 'State read failed',
        'tab.persona': 'Persona',
        'console.manage': 'Manage cards',
        'console.manageTitle': 'Overview cards',
        'console.manageHint': 'Overview shows only the cards you added. Unadded or removed cards take no space and trigger no extra reads.',
        'console.hideManager': 'Hide card manager',
        'console.directory': 'Available cards',
        'console.add': 'Add',
        'console.added': 'Added',
        'console.remove': 'Remove',
        'console.up': 'Move up',
        'console.down': 'Move down',
        'console.selected': 'Display order',
        'console.emptyTitle': 'Your overview is empty',
        'console.empty': 'No cards added yet. Pick one from the directory when you need it; nothing is shown until you add it.',
        'console.cleared': 'You cleared your overview. You can add cards again at any time.',
        'console.noWorkspace': 'No layout can be bound to a Host workspace; without a clear identity this will not reuse another workspace or fish layout.',
        'console.unavailable': 'The card layout could not be read; no cards are shown.',
        'console.restoreLegacy': 'Restore the old fixed overview',
        'console.restoreLegacyHint': 'Only when you click. New installs never get the old cards automatically.',
        'console.clearAll': 'Clear overview',
        'console.clearedTitle': 'Overview cleared',
        'console.actionFailed': 'Card layout action failed: {reason}',
        'console.general': 'General',
        'console.skipUnknown': 'Safely skipped {count} unknown cards.',
        'console.cardError': 'This card could not be read; the other cards continue to work.',
        'console.retry': 'Retry',
        'console.availabilityFailed': '{count} card(s) failed the availability check and were omitted from the directory.',
        'console.moodUserCount': '{count} user self-reports',
        'console.moodAgentOn': 'Agent enabled',
        'console.moodUserUnavailable': 'user ledger unavailable',
        'console.moodAgentOff': 'Agent disabled',
        'console.moodAgentUnknown': 'Agent state unknown',
        'console.moodDerived': 'Agent derived: valence {valence} · energy {energy} · tension {tension}',
        'console.personaSaved': 'Saved; awaiting host attachment',
        'console.personaAttached': 'Attached; not yet verified as effective',
        'console.personaVerified': 'Verified effective',
        'console.personaEmpty': 'No persona configured',
        'console.personaHelp': '{sources} sources · {prefs} long-term preferences',
        'console.routineValid': '{sleep} – {wake} · {timeZone}',
        'console.routineMissing': 'No A routine configured',
        'console.card.source.desc': 'Whether the current data source is connected, with its read-only path alias.',
        'console.card.rhythm.desc': 'rhythm.json read status; corrupt content is never shown partially.',
        'console.card.today.desc': 'Today’s date, rest window and today plan.',
        'console.card.heartbeat.desc': 'Read-only match status for A heartbeat or similar tasks.',
        'console.card.delivery.desc': 'Last delivery time; no record when absent.',
        'console.card.heartbeat-details.desc': 'The detailed read-only panel for matched heartbeat tasks.',
        'console.card.dream.desc': 'Dream entries in shared state; no automatic dream generation.',
        'console.card.legacy-mood.desc': 'Legacy rhythm.json.mood value; subject unconfirmed, never migrated to C.',
        'console.card.dates.desc': 'Count and nearest date of anniversaries; no reminders or scheduling.',
        'console.card.modules.desc': 'A–I implementation-stage summary; details live on the Modules page.',
        'console.card.routine-summary.desc': 'Current A routine summary; does not authorize the heartbeat.',
        'console.card.mood-summary.desc': 'C user-report count and Agent derived-state summary without source text.',
        'card.fDiary': 'F diary summary',
        'card.autonomy': 'Autonomy status',
        'card.gProactive': 'G local reminders',
        'console.card.f-diary-summary.desc': 'Local F diary counts, latest record and quarantine count; no body text.',
        'console.card.autonomy-status.desc': 'Autonomous authorization phase, budget, latest outcome and next time; no internal reasoning.',
        'console.card.g-proactive.desc': 'G local reminder centre, authorization phase and latest results; no diary body, no claim of background or external delivery.',
        'console.fDiarySummary': '{count} visible entries · {quarantined} quarantined',
        'console.fDiaryLatest': 'Latest: {time}',
        'console.autonomySummary': 'Phase: {phase} · model calls today {used}/{limit}',
        'console.autonomyNext': 'Next: {time}',
        'console.autonomyLast': 'Latest outcome: {outcome}',
        'console.gSummary': '{count} local reminders · {pending} pending checks',
        'console.gNext': 'Next eligible reminder: {time}',
    'autonomy.title': 'Autonomy',
    'life.title': 'Autonomous life',
    'life.subtitle': 'Driven by existing A heartbeat opportunities; off by default and limited to separately confirmed local permissions and budget.',
    'card.life': 'Autonomous life status',
    'card.continuity': 'Individual continuity',
    'console.card.continuity-status.desc': 'Current archive version, pending growth and snapshot/adaptation summary; no automatic collection or apply.',
    'console.card.life-status.desc': 'Current mode, latest activity, whether the next opportunity is unknown, skip reasons and today’s budget; no internal reasoning.',
    'console.lifeSummary': 'Phase: {phase} · activities today {used}/{limit}',
    'console.lifeNextUnknown': 'Next opportunity: chosen by A heartbeat, unknown',
    'console.lifeLast': 'Latest: {outcome} ({reason})',
        'autonomy.subtitle': 'Unified autonomous wake and model calls are off by default; they run only after separate confirmation and within budget.',
        'autonomy.phase.off': 'Not authorized',
        'autonomy.phase.active': 'Authorized',
        'autonomy.phase.paused': 'Paused',
  'autonomy.phase.resting': 'Resting',
  'autonomy.phase.needs-attention': 'Needs attention',
  'autonomy.phase.stop-pending': 'Stop pending (not saved)',
        'autonomy.outcome.quiet': 'quiet',
        'autonomy.outcome.rest': 'rest',
        'autonomy.outcome.resting': 'resting',
        'autonomy.outcome.review': 'review only',
        'autonomy.outcome.idea': 'new idea',
        'autonomy.outcome.unauthorized': 'not authorized',
        'autonomy.outcome.unauthorized-action': 'unauthorized action',
        'autonomy.outcome.budget-exhausted': 'budget exhausted',
        'autonomy.outcome.timeout': 'model timeout',
        'autonomy.outcome.invalid-response': 'invalid response',
        'autonomy.outcome.unknown-intent': 'unknown intent',
        'autonomy.outcome.expired-intent': 'expired intent',
        'autonomy.outcome.model-disabled': 'model disabled',
        'autonomy.outcome.model-unavailable': 'model unavailable',
        'autonomy.outcome.model-error': 'model error',
        'autonomy.outcome.late-result-discarded': 'late result discarded',
        'autonomy.outcome.fault': 'fault',
        'autonomy.outcome.fault-interrupted': 'interrupted',
        'autonomy.outcome.context-failed': 'context failed',
        'autonomy.outcome.diary-write': 'diary written',
        'autonomy.outcome.diary-write-unavailable': 'diary write unavailable',
        'autonomy.outcome.no-candidates': 'no candidates',
        'autonomy.outcome.unknown': 'unknown',
        'console.card.persona-status.desc': 'I persona saved, attached and verified status; no persona source text.',
        'console.card.overview-notes.desc': 'The capability and boundary notes from the old overview.',
        'persona.loading': 'Reading persona configuration…',
        'persona.title': 'Persona & expression',
        'persona.subtitle': 'Protect your existing voice first, then change it through preview and confirmation. I works on its own without A or H.',
        'persona.hostTitle': 'Saved and host attachment',
        'persona.savedYes': 'Saved',
        'persona.savedNo': 'Not saved',
        'persona.attachedYes': 'Attached',
        'persona.attachedNo': 'Not attached',
        'persona.verifiedYes': 'Verified effective',
        'persona.verifiedNo': 'Not verified as effective',
        'persona.hostNote': 'Saved only means written to this plugin’s own data; attached means registered with the Host systemPrompt; verified effective means the Host assemble contains exactly one copy of this text.',
        'persona.sourceTitle': 'Persona sources',
        'persona.sourceHint': 'Only sources you paste or import are used; other files are never scanned. Sources sharing a section key compete by priority; locked content is never silently overwritten.',
        'persona.sourceEmpty': 'No persona sources yet. You can also use preferences only.',
        'persona.label': 'Source name',
        'persona.key': 'Section key',
        'persona.keyHint': 'Blank uses the source name; the same key marks a conflicting section.',
        'persona.sourceText': 'Original text (keep your wording)',
        'persona.scope': 'Scope',
        'persona.priority': 'Priority',
        'persona.addSource': 'Preview add source',
        'persona.preferenceTitle': 'Confirmed long-term preferences',
        'persona.preferenceHint': 'Only confirmed long-term changes are stored here; temporary expressions are not.',
        'persona.preferenceEmpty': 'No confirmed long-term preferences yet.',
        'persona.wishTitle': 'Make a wish first',
        'persona.wishHint': 'A temporary expression never becomes a long-term rule; ambiguity is asked first. Analysis does not write; before confirming you can edit, decline or close the suggestion.',
        'persona.wishPlaceholder': 'e.g. be concise at work, otherwise as before',
        'persona.wishAnalyze': 'Analyze this wish',
        'persona.wishNotSaved': 'Analysis only — nothing was written to your persona.',
        'persona.kind.temporary': 'Temporary: only for the agreed current scope; never stored as a long-term rule.',
        'persona.kind.long_term': 'Long-term change: still requires preview and confirmation before saving.',
        'persona.kind.joke': 'Looks like a joke: not treated as a long-term rule.',
        'persona.kind.ambiguous': 'Ambiguous: clarify the subject and scope first; never saved automatically.',
        'persona.previewForPreference': 'Rephrase as a long-term preference and preview',
        'persona.historyTitle': 'Version history',
        'persona.historyEmpty': 'No rollback versions yet.',
        'persona.rollback': 'Preview rollback to this version',
        'persona.conflictsTitle': 'Section conflicts and locks',
        'persona.conflictLine': '“{key}” has multiple sources; priority winner: {winner}',
        'persona.conflictNone': 'No section conflicts right now.',
        'persona.preferences': 'Long-term preferences',
        'persona.preferenceText': 'Preference text',
        'persona.addPreference': 'Preview add long-term preference',
        'persona.removeSource': 'Remove source',
        'persona.removePreference': 'Remove preference',
        'persona.lockSource': 'Lock',
        'persona.unlockSource': 'Unlock',
        'persona.locked': 'Locked',
        'persona.previewTitle': 'Review the difference',
        'persona.confirm': 'Confirm apply',
        'persona.cancel': 'Cancel preview',
        'persona.applied': 'Applied and read back.',
        'persona.effectiveTitle': 'Current effective runtime prompt',
        'persona.effectiveEmpty': 'No runtime prompt yet; confirmed persona sources or long-term preferences will supply content.',
        'persona.exportRedacted': 'Show redacted export',
        'persona.exportHint': 'The export contains persona text and scope only; no internal ids, local paths or timestamps.',
        'persona.exportCopy': 'Export text',
        'persona.exportHide': 'Hide export',
        'persona.scope.global': 'Global',
        'persona.scope.work': 'Work',
        'persona.warningShort': 'A locked section is very short; the system warns without removing or editing locked content.',
        'persona.historyCount': '{sources} sources · {prefs} preferences',
        'persona.actionError': 'Action failed: {code}',
        'persona.formError': 'Please provide a name and original text.',
        'persona.changedCount': '{count} unknown states.',
        'persona.badge': 'I works alone',
        'persona.raisePriority': 'Raise priority',
        'persona.lowerPriority': 'Lower priority',
        'persona.importTitle': 'Import preview',
        'persona.importHint': 'Paste a redacted export; review the difference first, nothing is written before confirmation.',
        'persona.importPreview': 'Preview import',
        'persona.importInvalid': 'That text is not a valid Soulheart persona export.',
        'persona.previewDiff': 'Difference and scope',
        'tab.sleep': 'Sleep & dreams',
        'tab.days': 'Small days',
        'tab.dates': 'Anniversaries',
        'card.sleepSummary': 'Sleep & dream summary',
        'card.daySummary': 'Small days & plan summary',
        'card.datesSummary': 'Anniversary summary',
        'console.card.sleep-summary.desc': 'Sleep tracking, tonight’s dream suppression and saved/life dream counts; no dream text.',
        'console.card.day-summary.desc': 'Plan, proposal and interest counts; no details.',
        'console.card.dates-summary.desc': 'Anniversary, hidden, candidate and reminder-eligible counts; hidden titles are never shown.',
        'console.sleepSummary': '{tracking} · {current} · saved dreams {dreams} · life simulated dreams {life}',
        'console.sleepTrackingOn': 'Sleep tracking: on',
        'console.sleepTrackingOff': 'Sleep tracking: off',
        'console.sleepNoCurrent': 'no sleep in progress',
        'console.sleepCurrent': 'sleep in progress',
        'console.sleepNeedsConfirm': 'sleep needs confirmation',
        'console.sleepSuppressed': 'No dream recording tonight: {date} ({tz})',
        'console.sleepLegacy': 'legacy rhythm fields read-only',
        'console.daySummary': 'Plans {plans} · active {active} · paused {paused} · pending proposals {proposals} · interests {interests}',
        'console.datesSummary': 'Anniversaries {events} · hidden {hidden} · pending candidates {candidates} · reminder-eligible {eligible}',
        'g.sourceDates': 'Use date/anniversary reminders (separate, off by default)',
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
.soulheart-console-order{display:grid;gap:8px;padding-left:20px;margin:8px 0 12px}
.soulheart-console-order li{padding:6px 0;overflow-wrap:anywhere}
.soulheart-console-order-actions{display:inline-flex;gap:6px;flex-wrap:wrap;margin-left:8px}
.soulheart-console-directory{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:10px;margin:8px 0 12px}
.soulheart-console-manager{margin-bottom:14px}
.soulheart-console-empty{margin-top:24px}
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
.soulheart-source-stack{display:flex;flex-direction:column;gap:12px;margin-top:16px}
.soulheart-source-card{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:16px 18px}
.soulheart-source-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.soulheart-source-title{margin:0;font-size:15px;line-height:1.4;font-weight:650}
.soulheart-source-copy{margin:6px 0 0;font-size:12.5px;line-height:1.65;color:var(--dsw-alias-label-secondary)}
.soulheart-field-label{display:block;margin:12px 0 5px;font-size:12px;line-height:1.5;font-weight:600}
.soulheart-input{display:block;width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:9px 11px;font:inherit;font-size:12.5px;line-height:1.4}
.soulheart-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.soulheart-routine-textarea{min-height:88px;resize:vertical}
.soulheart-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:10px}
.soulheart-button{appearance:none;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1.4;font-weight:600;padding:7px 12px;cursor:pointer}
.soulheart-button:disabled{opacity:.5;cursor:default}
.soulheart-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.soulheart-button-quiet{background:transparent;color:var(--dsw-alias-label-secondary)}
.soulheart-source-current-path{margin:8px 0 0;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;line-height:1.55;overflow-wrap:anywhere}
.soulheart-source-meta{margin:4px 0 0;font-size:12px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.soulheart-message{margin-top:12px;padding:9px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:1.6}
.soulheart-message-error{border-color:var(--dsw-alias-state-error-primary)}
.soulheart-message-ok{border-color:var(--dsw-alias-state-success-primary)}
.soulheart-migration-note{margin:10px 0 0;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:1.65}
.soulheart-backup-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:9px 0;border-top:1px solid var(--dsw-alias-border-l1);font-size:12px;line-height:1.5}
.soulheart-backup-name{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11.5px;overflow-wrap:anywhere}
.soulheart-file-input{max-width:100%;font:inherit;font-size:12px}
.soulheart-file-selected{margin:6px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.soulheart-source-footnote{margin:16px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
@media (max-width:640px){.soulheart-wrap{padding:22px 16px 40px}.soulheart-title{font-size:26px}.soulheart-header{gap:12px}.soulheart-mark{width:42px;height:42px;border-radius:13px}.soulheart-notice{padding:12px 13px}.soulheart-card{min-height:108px;padding:14px}.soulheart-module{min-height:0}.soulheart-card-value{font-size:19px}.soulheart-refresh{margin-left:0}.soulheart-console-order-actions{display:flex;margin-left:0;margin-top:5px}.soulheart-console-directory{grid-template-columns:1fr}}
.soulheart-continuity-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px;margin-top:12px}
.soulheart-continuity-item{margin-top:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:12px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.soulheart-continuity-item-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.soulheart-continuity-text{margin:8px 0 0;font-size:13px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere}
.soulheart-continuity-meta{margin:5px 0 0;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.soulheart-continuity-pre{margin:8px 0 0;padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);font:inherit;font-size:11.5px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;max-height:340px;overflow:auto}
.soulheart-check-row{display:flex;align-items:flex-start;gap:8px;margin:6px 0;font-size:12.5px;line-height:1.55}
.soulheart-check-row input{flex:none;margin-top:3px}
.soulheart-check-row span{overflow-wrap:anywhere}
@media (max-width:640px){.soulheart-continuity-grid{grid-template-columns:1fr}.soulheart-continuity-item{padding:11px}}
.soulheart-guide-banner{margin:0 0 16px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-2);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.soulheart-guide-banner-copy{margin:0;font-size:12.5px;line-height:1.6}
.soulheart-guide-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.soulheart-guide-sections{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0}
.soulheart-guide-sections button[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary)}
.soulheart-guide-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px;margin-top:12px}
.soulheart-guide-card{min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;box-sizing:border-box}
.soulheart-guide-card h4{margin:0;font-size:13.5px;line-height:1.45}
.soulheart-guide-card p{margin:5px 0 0;font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.soulheart-guide-pre{margin:8px 0 0;padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);font:inherit;font-size:11.5px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.soulheart-guide-row{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;margin:8px 0}
.soulheart-guide-row>*{min-width:0}
.soulheart-guide-grow{flex:1 1 200px}
.soulheart-guide-pill{display:inline-block;padding:2px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.soulheart-guide-radio{display:flex;align-items:flex-start;gap:6px;font-size:12px;line-height:1.55;margin:4px 0;overflow-wrap:anywhere}
.soulheart-guide-radio input{flex:none;margin-top:3px}
.soulheart-guide-subhead{margin:16px 0 6px;font-size:14px;line-height:1.4;font-weight:650}
.soulheart-guide-inline{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;line-height:1.55}
.soulheart-guide-textarea{width:100%;min-height:96px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:9px 11px;font:inherit;font-size:12px;line-height:1.55;resize:vertical}
@media (max-width:480px){.soulheart-guide-banner{align-items:stretch}.soulheart-guide-sections{gap:4px}.soulheart-guide-sections button{flex:1 1 auto}.soulheart-guide-row>.soulheart-input{flex-basis:100%}}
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
      if (typeof value === 'number' && Number.isFinite(value)) value = new Date(value).toISOString();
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
      if (!Array.isArray(tasks)) return null;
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

    function sourceBasisText(t, basis) {
      if (basis === 'configured') return t('source.configured');
      if (basis === 'environment') return t('source.environment');
      if (basis === 'checkout-parent') return t('source.checkoutParent');
      if (basis === 'workspace-default') return t('source.workspace');
      return t('source.none');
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

    function isConsoleRecord(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    function consoleHeartbeatView(data) {
      const heartbeat = data?.heartbeat;
      if (!isConsoleRecord(heartbeat)) return { kind: 'invalid', tasks: [], invalidCount: 0 };
      if (!Array.isArray(heartbeat.tasks)) return { kind: 'invalid', tasks: [], invalidCount: 0 };
      const tasks = [];
      let invalidCount = 0;
      for (const task of heartbeat.tasks) {
        if (!isConsoleRecord(task)
          || typeof task.id !== 'string' || task.id.length === 0
          || typeof task.title !== 'string'
          || typeof task.status !== 'string' || task.status.length === 0) {
          invalidCount += 1;
          continue;
        }
        tasks.push(task);
      }
      if (heartbeat.status === 'error') return { kind: 'error', tasks: [], invalidCount };
      if (heartbeat.status === 'unavailable') return { kind: 'unavailable', tasks: [], invalidCount };
      if (heartbeat.status !== 'ok') {
        if (tasks.length === 0 && invalidCount > 0) return { kind: 'invalid', tasks: [], invalidCount };
        return { kind: 'unknown', tasks: [], invalidCount };
      }
      if (tasks.length > 0) return { kind: 'ok', tasks, invalidCount };
      if (invalidCount > 0) return { kind: 'invalid', tasks: [], invalidCount };
      return { kind: 'empty', tasks: [], invalidCount: 0 };
    }

    function requireHeartbeatView(data) {
      const view = consoleHeartbeatView(data);
      if (view.kind === 'invalid') throw new Error('console heartbeat data invalid');
      return view;
    }

    function consoleHeartbeatValue(t, view) {
      if (view.kind === 'ok') {
        const task = primaryTask(view.tasks);
        return task ? taskStatusText(t, task.status) : t('value.unavailable');
      }
      if (view.kind === 'empty') return t('heartbeat.stateEmpty');
      if (view.kind === 'unknown') return t('heartbeat.stateUnknown');
      if (view.kind === 'unavailable') return t('value.unavailable');
      if (view.kind === 'error') return t('value.unreadable');
      return t('value.unavailable');
    }

    function readStateDomain(data) {
      const state = data?.state;
      if (state !== undefined && state !== null && !isConsoleRecord(state)) throw new Error('console state data invalid');
      const stateOk = state?.status === 'ok';
      return { state, stateOk, value: stateOk ? state.data : null };
    }

    function readSourceCard({ t, data, loading, error }) {
      const { state, stateOk } = readStateDomain(data);
      const loadingValue = t('value.loading');
      const disconnected = t('value.disconnected');
      let sourceValue;
      if (loading) sourceValue = loadingValue;
      else if (error) sourceValue = disconnected;
      else if (stateOk) sourceValue = t('value.connected');
      else if (state?.status === 'unconfigured') sourceValue = t('value.unconfigured');
      else sourceValue = disconnected;
      let sourceHelp;
      if (state?.source?.displayPath) sourceHelp = `${state.source.displayPath} · ${sourceBasisText(t, state.source.basis)}`;
      else sourceHelp = t('source.none');
      return { id: 'source', label: t('card.source'), value: sourceValue, help: sourceHelp };
    }

    function readRhythmCard({ t, lang, data, loading, error }) {
      const { state, stateOk } = readStateDomain(data);
      const loadingValue = t('value.loading');
      const disconnected = t('value.disconnected');
      const stateHelp = state?.source?.displayPath || t('source.none');
      let readHelp;
      if (stateOk) readHelp = `${t('source.readOnly')} · ${t('source.lastRead')} ${formatDateTime(data.fetchedAt, lang)}`;
      else readHelp = stateHelp;
      return { id: 'rhythm', label: t('card.rhythm'), value: loading ? loadingValue : error ? disconnected : readStatusLabel(t, state?.status), help: readHelp };
    }

    function readTodayCard({ t, data, loading, error }) {
      const { value } = readStateDomain(data);
      const unavailable = loading ? t('value.loading') : error ? t('value.disconnected') : t('value.notRead');
      let todayValue = unavailable;
      let todayHelp;
      if (value) {
        todayValue = value.date;
        todayHelp = [`${t('sleep.window')} ${value.sleep_at} – ${value.wake_at}`];
        if (value.today_plan) todayHelp.push(`${t('today.plan')} ${value.today_plan}`);
      }
      return { id: 'today', label: t('card.today'), value: todayValue, help: todayHelp };
    }

    function readRoutineSummaryCard({ t, data, loading, error }) {
      const routine = data?.routine;
      if (routine !== undefined && routine !== null && !isConsoleRecord(routine)) throw new Error('console routine data invalid');
      const unavailable = loading ? t('value.loading') : error ? t('value.disconnected') : t('value.notRead');
      let routineValue = unavailable;
      let routineHelp = null;
      if (!loading && !error) {
        if (routine?.status === 'valid' && routine.config) {
          routineValue = t('console.routineValid', {
            sleep: routine.config.sleepAt, wake: routine.config.wakeAt, timeZone: routine.config.timeZone,
          });
          routineHelp = routine.forecast?.nextHeartbeatAt || routine.forecast?.nextHeartbeat || null;
        } else if (routine?.status === 'missing') routineValue = t('console.routineMissing');
        else if (routine?.status === 'invalid' || routine?.status === 'unreadable') routineValue = t('value.unreadable');
      }
      return { id: 'routine-summary', label: t('card.routine'), value: routineValue, help: routineHelp };
    }

    function readHeartbeatCard({ t, data, loading, error }) {
      if (loading) return { id: 'heartbeat', label: t('card.heartbeat'), value: t('value.loading'), help: null };
      if (error) return { id: 'heartbeat', label: t('card.heartbeat'), value: t('value.disconnected'), help: null };
      const view = requireHeartbeatView(data);
      let heartbeatHelp;
      if (view.kind === 'ok') {
        const task = primaryTask(view.tasks);
        heartbeatHelp = [task.title || task.id, t('heartbeat.matchShort')];
        if (view.invalidCount > 0) heartbeatHelp.push(t('heartbeat.invalidSkipped', { count: view.invalidCount }));
      } else if (view.kind === 'unavailable') heartbeatHelp = t('heartbeat.unavailable');
      else if (view.kind === 'error') heartbeatHelp = t('heartbeat.error');
      else if (view.kind === 'unknown') heartbeatHelp = t('heartbeat.unverified');
      else if (view.kind === 'empty') heartbeatHelp = t('heartbeat.emptyHelp');
      return { id: 'heartbeat', label: t('card.heartbeat'), value: consoleHeartbeatValue(t, view), help: heartbeatHelp };
    }

    function readDeliveryCard({ t, lang, data, loading, error }) {
      if (loading) return { id: 'delivery', label: t('card.delivery'), value: t('value.loading'), help: null };
      if (error) return { id: 'delivery', label: t('card.delivery'), value: t('value.disconnected'), help: null };
      const view = requireHeartbeatView(data);
      let deliveryValue = t('value.noRecord');
      let deliveryHelp;
      if (view.kind === 'ok') {
        const task = primaryTask(view.tasks);
        const delivered = task?.lastDelivery?.deliveredAt || task?.lastDelivery?.scheduledAt;
        if (typeof delivered === 'string' && delivered.length > 0) {
          deliveryValue = formatDateTime(delivered, lang);
          deliveryHelp = t('delivery.caveat');
        }
      } else if (view.kind === 'unavailable') deliveryValue = t('value.unavailable');
      else if (view.kind === 'error') deliveryValue = t('value.unreadable');
      else if (view.kind === 'unknown') { deliveryValue = t('heartbeat.stateUnknown'); deliveryHelp = t('heartbeat.unverified'); }
      return { id: 'delivery', label: t('card.delivery'), value: deliveryValue, help: deliveryHelp };
    }

    function readHeartbeatDetailsCard({ data, loading, error }) {
      if (loading || error) return null;
      return requireHeartbeatView(data);
    }

    function readDreamCard({ t, data, loading, error }) {
      const { value } = readStateDomain(data);
      const unavailable = loading ? t('value.loading') : error ? t('value.disconnected') : t('value.notRead');
      let dreamValue = unavailable;
      if (value) dreamValue = value.dream || t('value.noRecord');
      return { id: 'dream', label: t('card.dream'), value: dreamValue, help: value ? t('dream.note') : null, text: Boolean(value && value.dream) };
    }

    function readLegacyMoodCard({ t, data, loading, error }) {
      const { value } = readStateDomain(data);
      const unavailable = loading ? t('value.loading') : error ? t('value.disconnected') : t('value.notRead');
      let moodValue = unavailable;
      if (value) moodValue = value.mood || t('value.noRecord');
      return { id: 'legacy-mood', label: t('card.mood'), value: moodValue, help: value ? t('mood.note') : null, text: Boolean(value && value.mood) };
    }

    function readDatesCard({ t, data, loading, error }) {
      const { value } = readStateDomain(data);
      const unavailable = loading ? t('value.loading') : error ? t('value.disconnected') : t('value.notRead');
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
      return { id: 'dates', label: t('card.dates'), value: datesValue, help: datesHelp };
    }

    function readMoodSummaryCard({ t, data, loading, error }) {
      const mood = data?.cMoodSummary;
      if (mood !== undefined && mood !== null && !isConsoleRecord(mood)) throw new Error('console mood summary data invalid');
      const unavailable = loading ? t('value.loading') : error ? t('value.disconnected') : t('value.notRead');
      let moodValue = unavailable;
      let moodHelp = null;
      if (!loading && !error) {
        if (mood?.ok) {
          const agentText = mood.agentEnabled === true ? t('console.moodAgentOn')
            : mood.agentEnabled === false ? t('console.moodAgentOff') : t('console.moodAgentUnknown');
          const userKnown = mood.userStatus === 'ok' || mood.userStatus === 'missing';
          moodValue = `${userKnown ? t('console.moodUserCount', { count: mood.userActiveCount ?? 0 }) : t('console.moodUserUnavailable')} · ${agentText}`;
          if (mood.agentDerived) moodHelp = t('console.moodDerived', mood.agentDerived);
        } else moodValue = t('value.unavailable');
      }
      return { id: 'mood-summary', label: t('card.moodSummary'), value: moodValue, help: moodHelp };
    }

    function readFDiarySummaryCard({ t, lang, data, loading, error }) {
      const summary = data?.fDiarySummary;
      if (summary !== undefined && summary !== null && !isConsoleRecord(summary)) throw new Error('console F diary summary data invalid');
      if (loading) return { id: 'f-diary-summary', label: t('card.fDiary'), value: t('value.loading') };
      if (error) return { id: 'f-diary-summary', label: t('card.fDiary'), value: t('value.disconnected') };
      if (!summary?.ok) return { id: 'f-diary-summary', label: t('card.fDiary'), value: t('value.unavailable') };
      const value = t('console.fDiarySummary', { count: summary.count ?? 0, quarantined: summary.quarantinedCount ?? 0 });
      const help = summary.latestOccurredAt ? t('console.fDiaryLatest', { time: formatDateTime(summary.latestOccurredAt, lang) }) : null;
      return { id: 'f-diary-summary', label: t('card.fDiary'), value, help };
    }

    function autonomyOutcomeText(t, lang, outcome) {
      const key = `autonomy.outcome.${outcome || 'unknown'}`;
      return DICTIONARY[lang] && Object.prototype.hasOwnProperty.call(DICTIONARY[lang], key) ? t(key) : (outcome || t('autonomy.outcome.unknown'));
    }

    function readAutonomyStatusCard({ t, lang, data, loading, error }) {
      const autonomy = data?.autonomy;
      if (autonomy !== undefined && autonomy !== null && !isConsoleRecord(autonomy)) throw new Error('console autonomy data invalid');
      if (loading) return { id: 'autonomy-status', label: t('card.autonomy'), value: t('value.loading') };
      if (error) return { id: 'autonomy-status', label: t('card.autonomy'), value: t('value.disconnected') };
      if (!autonomy?.ok) return { id: 'autonomy-status', label: t('card.autonomy'), value: t('value.unavailable') };
      const phaseKey = `autonomy.phase.${autonomy.phase || 'off'}`;
      const phase = DICTIONARY[lang] && Object.prototype.hasOwnProperty.call(DICTIONARY[lang], phaseKey) ? t(phaseKey) : (autonomy.phase || 'unknown');
      const value = t('console.autonomySummary', {
        phase, used: autonomy.budget?.calls ?? 0, limit: autonomy.budget?.limits?.maxCallsPerDay ?? 0,
      });
      const parts = [];
      const sourceName = (source) => source === 'diary-review' ? (lang === 'zh' ? '日记回顾' : 'diary review')
        : source === 'plan-check' ? (lang === 'zh' ? '计划检查' : 'plan check') : source;
      const sources = Array.isArray(autonomy.userSummary?.sources) ? autonomy.userSummary.sources : [];
      if (sources.length) parts.push(`${lang === 'zh' ? '来源类别' : 'Source categories'}: ${sources.map(sourceName).join(' / ')}`);
      if (autonomy.nextDueAtUtcMs) parts.push(t('console.autonomyNext', { time: formatDateTime(autonomy.nextDueAtUtcMs, lang) }));
      if (autonomy.lastDecision?.outcome) {
        const categories = Array.isArray(autonomy.lastDecision.candidates) ? autonomy.lastDecision.candidates.map(sourceName) : [];
        const outcome = autonomyOutcomeText(t, lang, autonomy.lastDecision.outcome) + (categories.length ? ` (${categories.join(' / ')})` : '');
        parts.push(t('console.autonomyLast', { outcome }));
      }
      return { id: 'autonomy-status', label: t('card.autonomy'), value, help: parts.length ? parts.join(' · ') : null };
    }

    function readLifeStatusCard({ t, lang, data, loading, error }) {
      const life = data?.autonomousLife;
      if (life !== undefined && life !== null && !isConsoleRecord(life)) throw new Error('console life data invalid');
      if (loading) return { id: 'life-status', label: t('card.life'), value: t('value.loading') };
      if (error) return { id: 'life-status', label: t('card.life'), value: t('value.disconnected') };
      if (!life?.ok) return { id: 'life-status', label: t('card.life'), value: t('value.unavailable') };
      const phaseKey = `autonomy.phase.${life.phase || 'off'}`;
      const phase = DICTIONARY[lang] && Object.prototype.hasOwnProperty.call(DICTIONARY[lang], phaseKey) ? t(phaseKey) : (life.phase || 'unknown');
      const value = t('console.lifeSummary', { phase, used: life.budget?.activities ?? 0, limit: life.policy?.dailyActivityLimit ?? 0 });
      const parts = [];
      if (life.policy?.mode) parts.push(`${lang === 'zh' ? '模式' : 'Mode'}: ${life.policy.mode}`);
      parts.push(t('console.lifeNextUnknown'));
      if (life.lastActivity) {
        const last = life.lastActivity;
        const outcome = last.outcome === 'completed' ? (lang === 'zh' ? '已完成' : 'completed')
          : last.outcome === 'skipped' ? (lang === 'zh' ? '已跳过' : 'skipped')
            : last.outcome === 'rest' ? (lang === 'zh' ? '休息' : 'rest')
              : last.outcome === 'quiet' ? (lang === 'zh' ? '安静' : 'quiet')
                : last.outcome === 'needs-review' ? (lang === 'zh' ? '待核对' : 'needs review')
                  : (last.outcome || 'unknown');
        parts.push(t('console.lifeLast', { outcome, reason: last.reason || 'unknown' }));
      }
      return { id: 'life-status', label: t('card.life'), value, help: parts.join(' · ') };
    }

    function readContinuityCard({ t, lang, data, loading, error }) {
      const summary = data?.continuitySummary;
      if (summary !== undefined && summary !== null && !isConsoleRecord(summary)) throw new Error('console continuity summary data invalid');
      if (loading) return { id: 'continuity-status', label: t('card.continuity'), value: t('value.loading') };
      if (error) return { id: 'continuity-status', label: t('card.continuity'), value: t('value.disconnected') };
      if (!summary?.ok) return { id: 'continuity-status', label: t('card.continuity'), value: t('value.unavailable') };
      const value = summary.activeBaselineId
        ? (lang === 'zh' ? `档案 v${summary.activeBaselineVersion ?? '?'} · ${summary.activeBaselineItemCount ?? 0} 项` : `Archive v${summary.activeBaselineVersion ?? '?'} · ${summary.activeBaselineItemCount ?? 0} items`)
        : (lang === 'zh' ? '尚未保存档案' : 'No archive saved yet');
      const parts = [];
      if (summary.pendingGrowthCount > 0) parts.push(lang === 'zh' ? `待决定成长 ${summary.pendingGrowthCount}` : `Growth decisions ${summary.pendingGrowthCount}`);
      parts.push(lang === 'zh' ? `快照 ${summary.snapshotCount ?? 0}` : `Snapshots ${summary.snapshotCount ?? 0}`);
      if (summary.lastAdaptationStatus) parts.push(lang === 'zh' ? `最近适配：${summary.lastAdaptationStatus}` : `Last apply: ${summary.lastAdaptationStatus}`);
      return { id: 'continuity-status', label: t('card.continuity'), value, help: parts.join(' · ') };
    }

    function readGProactiveCard({ t, lang, data, loading, error }) {
      const g = data?.gProactive;
      if (g !== undefined && g !== null && !isConsoleRecord(g)) throw new Error('console G proactive data invalid');
      if (loading) return { id: 'g-proactive', label: t('card.gProactive'), value: t('value.loading') };
      if (error) return { id: 'g-proactive', label: t('card.gProactive'), value: t('value.disconnected') };
      if (!g?.ok) return { id: 'g-proactive', label: t('card.gProactive'), value: t('value.unavailable') };
      const phaseLabels = lang === 'zh'
        ? { off: '未启用', active: '已启用', paused: '已暂停', stopped: '已停止', 'stop-pending': '停止待写入' }
        : { off: 'off', active: 'active', paused: 'paused', stopped: 'stopped', 'stop-pending': 'stop-pending' };
      const phase = phaseLabels[g.phase] || g.phase || 'unknown';
      const value = `${phase} · ${t('console.gSummary', { count: g.reminders?.length ?? 0, pending: g.pendingCount ?? 0 })}`;
      const parts = [];
      if (g.nextEvaluationAtUtcMs) parts.push(t('console.gNext', { time: formatDateTime(g.nextEvaluationAtUtcMs, lang) }));
      if (g.source?.blocked) parts.push(lang === 'zh' ? '来源已撤权，旧提醒已失效' : 'source revoked; old reminders invalidated');
      if (g.source?.available === false) parts.push(lang === 'zh' ? '来源暂不可读，不投递' : 'source unavailable; no delivery');
      if (g.deliveryError) parts.push(lang === 'zh' ? '投递状态需核对' : 'delivery needs checking');
      if (g.phase === 'stop-pending') parts.push(lang === 'zh' ? '停止未持久化，重启后仍受保护' : 'stop not persisted; restart guard is active');
      return { id: 'g-proactive', label: t('card.gProactive'), value, help: parts.length ? parts.join(' · ') : null };
    }

    function readPersonaStatusCard({ t, data, loading, error }) {
      const persona = data?.personaSummary;
      if (persona !== undefined && persona !== null && !isConsoleRecord(persona)) throw new Error('console persona summary data invalid');
      const unavailable = loading ? t('value.loading') : error ? t('value.disconnected') : t('value.notRead');
      let personaValue = unavailable;
      let personaHelp = null;
      if (!loading && !error) {
        if (persona?.ok === true) {
          personaValue = !persona.hasContent ? t('console.personaEmpty')
            : persona.verified ? t('console.personaVerified')
              : persona.attached ? t('console.personaAttached')
                : t('console.personaSaved');
          personaHelp = t('console.personaHelp', { sources: persona.sourceCount ?? 0, prefs: persona.preferenceCount ?? 0 });
        } else personaValue = t('value.unavailable');
      }
      return { id: 'persona-status', label: t('card.persona'), value: personaValue, help: personaHelp };
    }

    function readModulesCard({ t, data }) {
      const moduleStatus = data?.moduleStatus;
      if (moduleStatus !== undefined && moduleStatus !== null && !isConsoleRecord(moduleStatus)) throw new Error('console module status data invalid');
      const stageCounts = { planned: 0, research: 0, partial: 0, implemented: 0 };
      for (const item of MODULES) {
        if (Object.hasOwn(stageCounts, item.capabilityStage)) stageCounts[item.capabilityStage] += 1;
      }
      return { id: 'modules', label: t('card.modules'), value: t('module.stageCounts', stageCounts), help: t('modules.overviewHelp') };
    }

    function readOverviewNotesCard({ t, lang, data }) {
      return { id: 'overview-notes', label: t('scope.title'), value: null, help: null, text: false, notes: true, fetchedAt: data?.fetchedAt };
    }

    const CONSOLE_CARD_READERS = {
      source: readSourceCard, rhythm: readRhythmCard, today: readTodayCard,
      'routine-summary': readRoutineSummaryCard, heartbeat: readHeartbeatCard, delivery: readDeliveryCard,
      'heartbeat-details': readHeartbeatDetailsCard, dream: readDreamCard, 'legacy-mood': readLegacyMoodCard,
      dates: readDatesCard, 'mood-summary': readMoodSummaryCard, 'persona-status': readPersonaStatusCard,
      'f-diary-summary': readFDiarySummaryCard, 'autonomy-status': readAutonomyStatusCard, 'life-status': readLifeStatusCard,
      'continuity-status': readContinuityCard,
      'g-proactive': readGProactiveCard,
      'j-knowledge': readJKnowledgeCard,
      'sleep-summary': readSleepSummaryCard,
      'day-summary': readDayPlanSummaryCard,
      'dates-summary': readDatesSummaryCard,
      modules: readModulesCard, 'overview-notes': readOverviewNotesCard,
    };
    function HeartbeatDetails({ t, lang, model }) {
      if (!model) return null;
      const view = model;
      const section = (...children) => h('section', { className: 'soulheart-task-panel', 'aria-label': t('heartbeat.matchTitle') },
        h('h3', { className: 'soulheart-section-title' }, t('heartbeat.matchTitle')), ...children);
      if (view.kind === 'empty') return section(h('p', { className: 'soulheart-card-help' }, t('heartbeat.detailsEmpty')));
      if (view.kind !== 'ok') return section(h('p', { className: 'soulheart-card-help' }, consoleHeartbeatValue(t, view)));
      return section(
        h('p', { className: 'soulheart-section-sub' }, t('heartbeat.panelSubtitle')),
        ...view.tasks.map((task) => {
          const nextAt = task.scheduledAtLocal || task.scheduledAt;
          const nextText = task.status === 'active' && typeof nextAt === 'string' && nextAt
            ? formatDateTime(nextAt, lang)
            : t('heartbeat.none');
          const deliveredAt = task.lastDelivery?.deliveredAt || task.lastDelivery?.scheduledAt;
          const deliveryText = typeof deliveredAt === 'string' && deliveredAt
            ? formatDateTime(deliveredAt, lang)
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
        view.invalidCount > 0 ? h('p', { className: 'soulheart-card-help' }, t('heartbeat.invalidSkipped', { count: view.invalidCount })) : null,
        h('p', { className: 'soulheart-task-caveat' }, t('heartbeat.deliveryCaveat')));
    }

    class ConsoleCardBoundary extends React.Component {
      constructor(props) { super(props); this.state = { failed: false }; }
      static getDerivedStateFromError() { return { failed: true }; }
      componentDidCatch() {
        try { console.warn('soulheart.console.card_error', { cardId: this.props.cardId || null, kind: 'render' }); } catch { /* logging is best-effort and must not repeat the failure */ }
      }
      render() {
        return this.state.failed
          ? h(ConsoleCardFailure, { t: this.props.t, onRetry: this.props.onRetry })
          : this.props.children;
      }
    }

    function ConsoleCardFailure({ t, onRetry }) {
      return h('div', { className: 'soulheart-card soulheart-card-error', role: 'alert' },
        h('div', { className: 'soulheart-card-help' }, t('console.cardError')),
        onRetry ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: onRetry }, t('console.retry')) : null);
    }

    function ConsoleModelCard({ model }) {
      return model ? h(Card, model) : null;
    }

    function ConsoleOverviewNotes({ t, lang, data }) {
      return h('div', null,
        h('div', { className: 'soulheart-two-col' },
          h('div', { className: 'soulheart-list-card' },
            h('h3', { className: 'soulheart-list-title' }, t('scope.title')),
            h('ul', { className: 'soulheart-list' },
              h('li', null, t('scope.one')), h('li', null, t('scope.two')), h('li', null, t('scope.three')))),
          h('div', { className: 'soulheart-list-card' },
            h('h3', { className: 'soulheart-list-title' }, t('limits.title')),
            h('ul', { className: 'soulheart-list' },
              h('li', null, t('limits.one')), h('li', null, t('limits.two')), h('li', null, t('limits.three'))))),
        h('p', { className: 'soulheart-footnote' },
          t('footnote') + (data?.fetchedAt ? ` · ${t('lastLoaded')} ${formatDateTime(data.fetchedAt, lang)}` : '')));
    }

    function readJKnowledgeCard({ t, lang, data, loading, error }) {
      const j = data?.jKnowledgeSummary;
      if (j !== undefined && j !== null && !isConsoleRecord(j)) throw new Error('console J knowledge data invalid');
      if (loading) return { id: 'j-knowledge', label: t('card.jKnowledge'), value: t('value.loading') };
      if (error) return { id: 'j-knowledge', label: t('card.jKnowledge'), value: t('value.disconnected') };
      if (!j?.ok) return { id: 'j-knowledge', label: t('card.jKnowledge'), value: t('value.unavailable') };
      const s = j.summary ?? {};
      const value = lang === 'zh'
        ? `本地就绪 · 资料 ${s.sourceCount ?? 0} · 学习方向 ${s.activeDirections ?? 0}`
        : `local-ready · sources ${s.sourceCount ?? 0} · directions ${s.activeDirections ?? 0}`;
      const help = s.lastLearning
        ? (lang === 'zh' ? `最近学习：${s.lastLearning.status}${s.lastLearning.reason ? ' · ' + s.lastLearning.reason : ''}` : `Last learning: ${s.lastLearning.status}${s.lastLearning.reason ? ' · ' + s.lastLearning.reason : ''}`)
        : null;
      return { id: 'j-knowledge', label: t('card.jKnowledge'), value, help };
    }

    function readSleepSummaryCard({ t, data, loading, error }) {
      const summary = data?.sleepSummary;
      if (summary !== undefined && summary !== null && !isConsoleRecord(summary)) throw new Error('console sleep summary data invalid');
      if (loading) return { id: 'sleep-summary', label: t('card.sleepSummary'), value: t('value.loading') };
      if (error) return { id: 'sleep-summary', label: t('card.sleepSummary'), value: t('value.disconnected') };
      if (!summary?.ok) return { id: 'sleep-summary', label: t('card.sleepSummary'), value: t('value.unavailable') };
      const tracking = summary.sleepTrackingEnabled === true ? t('console.sleepTrackingOn') : t('console.sleepTrackingOff');
      const current = summary.currentSession
        ? (summary.currentSession.needsConfirmation ? t('console.sleepNeedsConfirm') : t('console.sleepCurrent'))
        : t('console.sleepNoCurrent');
      const value = t('console.sleepSummary', {
        tracking, current, dreams: summary.savedDreamCount ?? 0, life: summary.lifeDreamCount ?? 0,
      });
      const parts = [];
      if (summary.tonight?.suppressionActive === true) {
        parts.push(t('console.sleepSuppressed', {
          date: summary.tonight.nightDate ?? '—', tz: summary.tonight.timeZone ?? '—',
        }));
      }
      if (summary.legacyAvailable === true) parts.push(t('console.sleepLegacy'));
      return { id: 'sleep-summary', label: t('card.sleepSummary'), value, help: parts.length ? parts.join(' · ') : null };
    }

    function readDayPlanSummaryCard({ t, data, loading, error }) {
      const summary = data?.dayPlanSummary;
      if (summary !== undefined && summary !== null && !isConsoleRecord(summary)) throw new Error('console day-plan summary data invalid');
      if (loading) return { id: 'day-summary', label: t('card.daySummary'), value: t('value.loading') };
      if (error) return { id: 'day-summary', label: t('card.daySummary'), value: t('value.disconnected') };
      if (!summary?.ok) return { id: 'day-summary', label: t('card.daySummary'), value: t('value.unavailable') };
      return {
        id: 'day-summary', label: t('card.daySummary'),
        value: t('console.daySummary', {
          plans: summary.planCount ?? 0, active: summary.activePlanCount ?? 0, paused: summary.pausedPlanCount ?? 0,
          proposals: summary.draftProposalCount ?? 0, interests: summary.interestCount ?? 0,
        }),
      };
    }

    function readDatesSummaryCard({ t, data, loading, error }) {
      const summary = data?.datesSummary;
      if (summary !== undefined && summary !== null && !isConsoleRecord(summary)) throw new Error('console dates summary data invalid');
      if (loading) return { id: 'dates-summary', label: t('card.datesSummary'), value: t('value.loading') };
      if (error) return { id: 'dates-summary', label: t('card.datesSummary'), value: t('value.disconnected') };
      if (!summary?.ok) return { id: 'dates-summary', label: t('card.datesSummary'), value: t('value.unavailable') };
      return {
        id: 'dates-summary', label: t('card.datesSummary'),
        value: t('console.datesSummary', {
          events: summary.eventCount ?? 0, hidden: summary.hiddenCount ?? 0,
          candidates: summary.candidateCount ?? 0, eligible: summary.reminderEligibleCount ?? 0,
        }),
      };
    }

    const CONSOLE_CARDS = [
      { id: 'source', moduleId: 'core', titleKey: 'card.source', descriptionKey: 'console.card.source.desc', dataNeeds: ['state'], available: () => true, read: CONSOLE_CARD_READERS.source, render: ConsoleModelCard },
      { id: 'rhythm', moduleId: 'core', titleKey: 'card.rhythm', descriptionKey: 'console.card.rhythm.desc', dataNeeds: ['state'], available: () => true, read: CONSOLE_CARD_READERS.rhythm, render: ConsoleModelCard },
      { id: 'today', moduleId: 'core', titleKey: 'card.today', descriptionKey: 'console.card.today.desc', dataNeeds: ['state'], available: () => true, read: CONSOLE_CARD_READERS.today, render: ConsoleModelCard },
      { id: 'routine-summary', moduleId: 'A', titleKey: 'card.routine', descriptionKey: 'console.card.routine-summary.desc', dataNeeds: ['routine'], available: () => true, read: CONSOLE_CARD_READERS['routine-summary'], render: ConsoleModelCard },
      { id: 'heartbeat', moduleId: 'A', titleKey: 'card.heartbeat', descriptionKey: 'console.card.heartbeat.desc', dataNeeds: ['heartbeat'], available: () => true, read: CONSOLE_CARD_READERS.heartbeat, render: ConsoleModelCard },
      { id: 'delivery', moduleId: 'A', titleKey: 'card.delivery', descriptionKey: 'console.card.delivery.desc', dataNeeds: ['heartbeat'], available: () => true, read: CONSOLE_CARD_READERS.delivery, render: ConsoleModelCard },
      { id: 'heartbeat-details', moduleId: 'A', titleKey: 'card.heartbeatDetails', descriptionKey: 'console.card.heartbeat-details.desc', dataNeeds: ['heartbeat'], available: () => true, read: CONSOLE_CARD_READERS['heartbeat-details'], render: HeartbeatDetails },
      { id: 'dream', moduleId: 'B', titleKey: 'card.dream', descriptionKey: 'console.card.dream.desc', dataNeeds: ['state'], available: () => true, read: CONSOLE_CARD_READERS.dream, render: ConsoleModelCard },
      { id: 'legacy-mood', moduleId: 'C', titleKey: 'card.mood', descriptionKey: 'console.card.legacy-mood.desc', dataNeeds: ['state'], available: () => true, read: CONSOLE_CARD_READERS['legacy-mood'], render: ConsoleModelCard },
      { id: 'dates', moduleId: 'E', titleKey: 'card.dates', descriptionKey: 'console.card.dates.desc', dataNeeds: ['state'], available: () => true, read: CONSOLE_CARD_READERS.dates, render: ConsoleModelCard },
      { id: 'mood-summary', moduleId: 'C', titleKey: 'card.moodSummary', descriptionKey: 'console.card.mood-summary.desc', dataNeeds: ['cMoodSummary'], available: () => true, read: CONSOLE_CARD_READERS['mood-summary'], render: ConsoleModelCard },
      { id: 'f-diary-summary', moduleId: 'F', titleKey: 'card.fDiary', descriptionKey: 'console.card.f-diary-summary.desc', dataNeeds: ['fDiarySummary'], available: () => true, read: CONSOLE_CARD_READERS['f-diary-summary'], render: ConsoleModelCard },
      { id: 'autonomy-status', moduleId: 'core', titleKey: 'card.autonomy', descriptionKey: 'console.card.autonomy-status.desc', dataNeeds: ['autonomy'], available: () => true, read: CONSOLE_CARD_READERS['autonomy-status'], render: ConsoleModelCard },
      { id: 'life-status', moduleId: 'core', titleKey: 'card.life', descriptionKey: 'console.card.life-status.desc', dataNeeds: ['autonomousLife'], available: () => true, read: CONSOLE_CARD_READERS['life-status'], render: ConsoleModelCard },
      { id: 'continuity-status', moduleId: 'core', titleKey: 'card.continuity', descriptionKey: 'console.card.continuity-status.desc', dataNeeds: ['continuitySummary'], available: () => true, read: CONSOLE_CARD_READERS['continuity-status'], render: ConsoleModelCard },
      { id: 'g-proactive', moduleId: 'G', titleKey: 'card.gProactive', descriptionKey: 'console.card.g-proactive.desc', dataNeeds: ['gProactive'], available: () => true, read: CONSOLE_CARD_READERS['g-proactive'], render: ConsoleModelCard },
      { id: 'j-knowledge', moduleId: 'J', titleKey: 'card.jKnowledge', descriptionKey: 'console.card.j-knowledge.desc', dataNeeds: ['jKnowledgeSummary'], available: () => true, read: CONSOLE_CARD_READERS['j-knowledge'], render: ConsoleModelCard },
      { id: 'persona-status', moduleId: 'I', titleKey: 'card.persona', descriptionKey: 'console.card.persona-status.desc', dataNeeds: ['personaSummary'], available: () => true, read: CONSOLE_CARD_READERS['persona-status'], render: ConsoleModelCard },
      { id: 'modules', moduleId: 'core', titleKey: 'card.modules', descriptionKey: 'console.card.modules.desc', dataNeeds: ['moduleStatus'], available: () => true, read: CONSOLE_CARD_READERS.modules, render: ConsoleModelCard },
      { id: 'sleep-summary', moduleId: 'B', titleKey: 'card.sleepSummary', descriptionKey: 'console.card.sleep-summary.desc', dataNeeds: ['sleepSummary'], available: () => true, read: CONSOLE_CARD_READERS['sleep-summary'], render: ConsoleModelCard },
      { id: 'day-summary', moduleId: 'D', titleKey: 'card.daySummary', descriptionKey: 'console.card.day-summary.desc', dataNeeds: ['dayPlanSummary'], available: () => true, read: CONSOLE_CARD_READERS['day-summary'], render: ConsoleModelCard },
      { id: 'dates-summary', moduleId: 'E', titleKey: 'card.datesSummary', descriptionKey: 'console.card.dates-summary.desc', dataNeeds: ['datesSummary'], available: () => true, read: CONSOLE_CARD_READERS['dates-summary'], render: ConsoleModelCard },
      { id: 'overview-notes', moduleId: 'core', titleKey: 'scope.title', descriptionKey: 'console.card.overview-notes.desc', dataNeeds: ['state'], available: () => true, read: CONSOLE_CARD_READERS['overview-notes'], render: ConsoleOverviewNotes },
    ];
    function createConsoleCardRegistry(cards) {
      const list = [...cards];
      const byId = new Map();
      for (const card of list) {
        if (!card || typeof card.id !== 'string' || !card.id) throw new Error('console card id is required');
        if (byId.has(card.id)) throw new Error(`duplicate console card id: ${card.id}`);
        for (const field of ['moduleId', 'titleKey', 'descriptionKey', 'render']) if (!card[field]) throw new Error(`console card ${card.id} misses ${field}`);
        if (!Array.isArray(card.dataNeeds) || typeof card.available !== 'function') throw new Error(`console card ${card.id} has invalid data/availability`);
        if (card.read !== undefined && typeof card.read !== 'function') throw new Error(`console card ${card.id} has invalid read adapter`);
        byId.set(card.id, card);
      }
      return Object.freeze({
        list: Object.freeze(list), byId,
        resolve(ids) { return (Array.isArray(ids) ? ids : []).map((id) => byId.get(id)).filter(Boolean); },
      });
    }
    const CONSOLE_REGISTRY = createConsoleCardRegistry(CONSOLE_CARDS);
    const CONSOLE_CARD_BY_ID = CONSOLE_REGISTRY.byId;
    function readConsoleCard(def, context) {
      if (typeof def.read !== 'function') return { ok: true, model: null };
      try { return { ok: true, model: def.read(context) }; }
      catch {
        try { console.warn('soulheart.console.card_error', { cardId: def.id, kind: 'read' }); } catch { /* logging is best-effort */ }
        return { ok: false, model: null };
      }
    }

    function consoleCardAvailability(def, data) {
      try { return { ok: true, available: Boolean(def.available(data)) }; }
      catch {
        try { console.warn('soulheart.console.card_error', { cardId: def.id, kind: 'availability' }); } catch { /* logging is best-effort */ }
        return { ok: false, available: false };
      }
    }

    function ConsoleManager({ t, layout, onAction, busy, actionError, data }) {
      const selected = layout.selectedCardIds;
      const availability = CONSOLE_CARDS.map((card) => ({ card, ...consoleCardAvailability(card, data) }));
      const available = availability.filter((entry) => entry.ok && entry.available).map((entry) => entry.card);
      const availabilityFailed = availability.filter((entry) => !entry.ok).length;
      const unknownCount = selected.filter((id) => !CONSOLE_CARD_BY_ID.has(id)).length;
      return h('section', { className: 'soulheart-source-card soulheart-console-manager', 'aria-label': t('console.manageTitle') },
        h('h3', { className: 'soulheart-source-title' }, t('console.manageTitle')),
        h('p', { className: 'soulheart-source-copy' }, t('console.manageHint')),
        actionError ? h('div', { className: 'soulheart-migration-note', role: 'alert' }, actionError) : null,
        availabilityFailed > 0 ? h('p', { className: 'soulheart-card-help', role: 'status' }, t('console.availabilityFailed', { count: availabilityFailed })) : null,
        unknownCount > 0 ? h('p', { className: 'soulheart-card-help' }, t('console.skipUnknown', { count: unknownCount })) : null,
        h('h4', { className: 'soulheart-source-title' }, t('console.selected')),
        selected.length === 0
          ? h('p', { className: 'soulheart-source-copy' }, layout.state === 'cleared' ? t('console.cleared') : t('console.empty'))
          : h('ol', { className: 'soulheart-console-order' }, ...selected.map((id, index) => {
            const def = CONSOLE_CARD_BY_ID.get(id);
            if (!def) return null;
            return h('li', { key: id },
              h('span', null, t(def.titleKey)),
              h('span', { className: 'soulheart-console-order-actions' },
                h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || index === 0, onClick: () => onAction('move', { cardId: id, direction: 'up' }) }, t('console.up')),
                h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || index === selected.length - 1, onClick: () => onAction('move', { cardId: id, direction: 'down' }) }, t('console.down')),
                h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => onAction('remove', { cardId: id }) }, t('console.remove'))));
          })),
        h('h4', { className: 'soulheart-source-title' }, t('console.directory')),
        h('div', { className: 'soulheart-console-directory' }, ...available.map((def) => {
          const added = selected.includes(def.id);
          return h('article', { key: def.id, className: 'soulheart-list-card' },
            h('div', { style: { display: 'flex', gap: '10px', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap' } },
              h('strong', null, t(def.titleKey)),
              h('span', { className: 'soulheart-pill' }, added ? t('console.added') : (def.moduleId === 'core' ? t('console.general') : def.moduleId))),
            h('p', { className: 'soulheart-card-help' }, t(def.descriptionKey)),
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy || added, onClick: () => onAction('add', { cardId: def.id }) }, added ? t('console.added') : t('console.add')));
        })),
        selected.length > 0 ? h('div', { style: { marginTop: '8px' } },
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => onAction('clear', {}) }, t('console.clearAll'))) : null,
        h('div', { className: 'soulheart-console-legacy' },
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !layout.legacyCardIds?.length, onClick: () => onAction('restoreLegacy', {}) }, t('console.restoreLegacy')),
          h('p', { className: 'soulheart-card-help' }, t('console.restoreLegacyHint'))));
    }

    function Overview({ t, lang, data, loading, error, onRefresh, call }) {
      const notice = deriveNotice(t, data, loading, error);
      const [layout, setLayout] = React.useState(data?.console ?? null);
      const [managing, setManaging] = React.useState(false);
      const [busy, setBusy] = React.useState(false);
      const [actionError, setActionError] = React.useState('');
      const [retryTick, setRetryTick] = React.useState(0);
      React.useEffect(() => { setLayout(data?.console ?? null); }, [data?.console?.scopeKey, data?.console?.revision, data?.console?.state]);
      if (!call) return null;

      async function layoutAction(action, payload) {
        if (busy || !layout || layout.ok !== true) return;
        setBusy(true); setActionError('');
        try {
          const value = await call(`console.${action}`, {
            ...payload, workspaceId: layout.workspaceId, expectedRevision: layout.revision,
          });
          if (value?.ok && value.layout) { setLayout(value.layout); }
          else if (value?.current) { setLayout(value.current); setActionError(t('console.actionFailed', { reason: value.code || 'unknown' })); }
          else setActionError(t('console.actionFailed', { reason: value?.code || 'unknown' }));
        } catch (err) {
          setActionError(t('console.actionFailed', { reason: err instanceof Error ? err.message : String(err) }));
        } finally { setBusy(false); }
      }

      if (layout && layout.ok === true && layout.selectedCardIds.length === 0 && !managing) {
        return h('div', { role: 'tabpanel', id: 'soulheart-tab-overview', 'aria-labelledby': 'soulheart-tab-button-overview' },
          (error || loading) ? h(Notice, { t, notice, loading, onRefresh }) : null,
          h('section', { className: 'soulheart-list-card soulheart-console-empty', style: { marginTop: '24px' } },
            h('h2', { className: 'soulheart-section-title' }, t(layout.state === 'cleared' ? 'console.clearedTitle' : 'console.emptyTitle')),
            h('p', { className: 'soulheart-section-sub' }, t(layout.state === 'cleared' ? 'console.cleared' : 'console.empty')),
            h('button', { type: 'button', className: 'soulheart-button', onClick: () => setManaging(true) }, t('console.manage'))));
      }

      const selected = layout?.ok === true ? CONSOLE_REGISTRY.resolve(layout.selectedCardIds) : [];
      function retryCard() {
        setRetryTick((value) => value + 1);
        if (typeof onRefresh === 'function') onRefresh();
      }
      return h('div', { role: 'tabpanel', id: 'soulheart-tab-overview', 'aria-labelledby': 'soulheart-tab-button-overview' },
        h(Notice, { t, notice, loading, onRefresh }),
        h('div', { className: 'soulheart-section-head', style: { marginTop: '24px' } },
          h('h2', { className: 'soulheart-section-title' }, t('overview.title')),
          h('p', { className: 'soulheart-section-sub' }, t('overview.subtitle'))),
        layout?.ok === true
          ? h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' } },
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => setManaging((value) => !value), 'aria-expanded': managing }, t(managing ? 'console.hideManager' : 'console.manage')))
          : h('div', { className: 'soulheart-migration-note' }, t(layout ? 'console.unavailable' : 'console.noWorkspace')),
        managing && layout?.ok === true
          ? h(ConsoleManager, { t, layout, onAction: layoutAction, busy, actionError, data })
          : null,
        selected.length > 0
          ? h('div', { className: 'soulheart-grid' }, ...selected.map((def) => {
            const Renderer = def.render;
            const read = readConsoleCard(def, { t, lang, data, loading, error });
            return h(ConsoleCardBoundary, { key: `${def.id}:${data?.fetchedAt || ''}:${retryTick}`, t, cardId: def.id, onRetry: retryCard },
              read.ok ? h(Renderer, { t, lang, data, loading, error, model: read.model }) : h(ConsoleCardFailure, { t, onRetry: retryCard }));
          }))
          : null);
    }

    function Modules({ t, lang, data }) {
      const moduleLanguage = lang === 'zh' ? 'zh' : 'en';
      function moduleLabel(group, code) {
        const normalized = typeof code === 'string' && code.length > 0 ? code : 'unknown';
        const key = `module.${group}.${normalized}`;
        const value = t(key);
        return value === key ? t('module.stage.unknown') : value;
      }
      function stageText(stage) {
        const key = `module.stage.${stage}`;
        const value = t(key);
        return value === key ? t('module.stage.unknown') : value;
      }
      function stateRow(labelKey, value) {
        return h('div', { key: labelKey, style: { display: 'grid', gridTemplateColumns: '76px 1fr', gap: '8px', alignItems: 'baseline' } },
          h('span', { className: 'soulheart-card-label' }, t(labelKey)),
          h('span', null, value));
      }
      return h('div', { role: 'tabpanel', id: 'soulheart-tab-modules', 'aria-labelledby': 'soulheart-tab-button-modules' },
        h('div', { className: 'soulheart-section-head' },
          h('h2', { className: 'soulheart-section-title' }, t('modules.title')),
          h('p', { className: 'soulheart-section-sub' }, t('modules.subtitle'))),
        h('div', { className: 'soulheart-module-note' }, t('modules.connected')),
        h('div', { className: 'soulheart-module-grid' },
          MODULES.map((module) => {
            const status = data?.moduleStatus?.[module.id] ?? {};
            return h('article', { key: module.id, className: 'soulheart-module' },
              h('div', { className: 'soulheart-module-head' },
                h('span', { className: 'soulheart-letter', 'aria-hidden': true }, module.id),
                h('div', { className: 'soulheart-module-name' }, module.name[moduleLanguage]),
                h('span', { className: 'soulheart-pill' }, stageText(module.capabilityStage))),
              h('p', { className: 'soulheart-module-copy' }, module.summary[moduleLanguage]),
              h('div', { style: { display: 'grid', gap: '4px', marginTop: '10px', fontSize: '12px', lineHeight: '1.55' } },
                stateRow('module.field.implementation', stageText(module.capabilityStage)),
                stateRow('module.field.enablement', moduleLabel('enable', status.enablement)),
                stateRow('module.field.authorization', moduleLabel('auth', status.authorization)),
                stateRow('module.field.runtime', moduleLabel('run', status.runtime))),
              h('div', { className: 'soulheart-module-foot' },
                module.requiresMemory ? h('span', { className: 'soulheart-memory-note' }, t('module.memory')) : null));
          })),
        h('p', { className: 'soulheart-module-limit' }, t('modules.limit')));
    }

    function SourcePanel({ t, lang, data, loading, error, call, onSnapshot }) {
      const state = data?.state;
      const source = state?.source;
      const issueNotice = state
        && ['invalid-json', 'invalid-shape', 'incompatible-version', 'unreadable'].includes(state.status)
        ? deriveNotice(t, data, loading, error) : null;
      const currentPath = typeof source?.path === 'string' ? source.path : '';
      const [pathInput, setPathInput] = React.useState(currentPath);
      const [busy, setBusy] = React.useState(false);
      const [message, setMessage] = React.useState('');
      const [actionError, setActionError] = React.useState('');
      const [migration, setMigration] = React.useState(null);
      const [backups, setBackups] = React.useState([]);
      const [importFile, setImportFile] = React.useState(null);
      const [fileInputKey, setFileInputKey] = React.useState(0);
      const disabled = busy || loading;

      React.useEffect(() => { setPathInput(currentPath); }, [currentPath]);
      React.useEffect(() => { setMigration(null); }, [currentPath, data?.state?.revision]);
      React.useEffect(() => {
        let alive = true;
        if (!data?.state?.source) { setBackups([]); return () => { alive = false; }; }
        call('backups.list', {}).then((value) => {
          if (alive && value?.ok) setBackups(value.backups || []);
        }).catch(() => {});
        return () => { alive = false; };
      }, [currentPath, data?.state?.revision]);

      function actionErrorText(code, issues) {
        const key = `error.${code || 'generic'}`;
        let text = DICTIONARY[lang] && Object.prototype.hasOwnProperty.call(DICTIONARY[lang], key)
          ? t(key)
          : t('source.actionFailed', { reason: code || t('error.generic') });
        if (Array.isArray(issues) && issues.length > 0) {
          text += ` (${issues.slice(0, 4).map((issue) => issue.path).join(', ')})`;
        }
        return text;
      }

      async function run(work) {
        if (busy) return;
        setBusy(true); setMessage(''); setActionError('');
        try {
          await work();
        } catch (err) {
          setActionError(t('source.actionFailed', { reason: err instanceof Error ? err.message : String(err) }));
        } finally {
          setBusy(false);
        }
      }

      const selectSource = () => run(async () => {
        const value = await call('source.select', { path: pathInput, confirm: true });
        if (!value?.ok) { setActionError(actionErrorText(value?.code, value?.issues)); return; }
        onSnapshot(value.snapshot); setMessage(t('source.selected'));
      });
      const clearSource = () => run(async () => {
        const value = await call('source.clear', { confirm: true });
        if (!value?.ok) { setActionError(actionErrorText(value?.code, value?.issues)); return; }
        setMigration(null); onSnapshot(value.snapshot); setMessage(t('source.cleared'));
      });
      const resetSettings = () => run(async () => {
        const value = await call('settings.reset', { confirm: true });
        if (!value?.ok) { setActionError(actionErrorText(value?.code, value?.issues)); return; }
        setMigration(null); onSnapshot(value.snapshot); setMessage(t('source.settingsReset'));
      });
      const createTemplate = () => run(async () => {
        const value = await call('state.initialize', { path: pathInput, confirm: true });
        if (!value?.ok) { setActionError(actionErrorText(value?.code, value?.issues)); return; }
        setMigration(null); onSnapshot(value.snapshot); setMessage(t('source.created'));
      });
      const importSelected = () => run(async () => {
        if (!importFile) { setActionError(actionErrorText('import-text-required')); return; }
        const value = await call('state.import', { path: pathInput, text: importFile.text, confirm: true });
        if (!value?.ok) { setActionError(actionErrorText(value?.code, value?.issues)); return; }
        setImportFile(null); setFileInputKey((value) => value + 1); setMigration(null);
        onSnapshot(value.snapshot); setMessage(t('source.imported'));
      });
      const previewMigration = () => run(async () => {
        const value = await call('migration.preview', {});
        if (!value?.ok) { setActionError(actionErrorText(value?.code, value?.issues)); return; }
        setMigration(value);
      });
      const applyMigration = () => run(async () => {
        if (!migration || migration.status !== 'ready') return;
        const value = await call('migration.apply', { expectedRevision: migration.revision, confirm: true });
        if (!value?.ok) { setActionError(actionErrorText(value?.code, value?.issues)); return; }
        onSnapshot(value.snapshot); setMigration(null); setMessage(t('source.migrationApplied'));
      });
      const reloadBackups = () => run(async () => {
        const value = await call('backups.list', {});
        if (!value?.ok) { setActionError(actionErrorText(value?.code, value?.issues)); return; }
        setBackups(value.backups || []);
      });
      const restoreBackup = (name) => run(async () => {
        const value = await call('backups.restore', {
          name, confirm: true, expectedRevision: state?.revision ?? null,
        });
        if (!value?.ok) { setActionError(actionErrorText(value?.code, value?.issues)); return; }
        setMigration(null); onSnapshot(value.snapshot); setMessage(t('source.restored'));
      });

      const migrationText = migration?.status === 'ready'
        ? t('source.migrationReady', { count: (migration.preservedUnknownFields || []).length })
        : migration?.status === 'not-needed' ? t('source.migrationNotNeeded')
          : migration?.status === 'blocked' ? t('source.migrationBlocked') : '';

      return h('div', { role: 'tabpanel', id: 'soulheart-tab-source', 'aria-labelledby': 'soulheart-tab-button-source' },
        h('div', { className: 'soulheart-section-head' },
          h('h2', { className: 'soulheart-section-title' }, t('source.title')),
          h('p', { className: 'soulheart-section-sub' }, t('source.subtitle'))),
        actionError ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, actionError) : null,
        message ? h('div', { className: 'soulheart-message soulheart-message-ok', role: 'status' }, message) : null,
        h('div', { className: 'soulheart-source-stack' },
          h('section', { className: 'soulheart-source-card' },
            h('div', { className: 'soulheart-source-head' },
              h('h3', { className: 'soulheart-source-title' }, t('source.currentTitle')),
              state ? h('span', { className: 'soulheart-pill' }, readStatusLabel(t, state.status)) : null),
            h('div', { className: 'soulheart-source-current-path' }, source?.path || t('source.currentNone')),
            source?.path ? h('div', { className: 'soulheart-source-meta' }, sourceBasisText(t, source.basis)) : null,
            issueNotice
              ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'status' },
                  h('strong', null, issueNotice.title),
                  h('div', null, issueNotice.body))
              : null,
            state?.settings && state.settings !== 'ok' && state.settings !== 'missing'
              ? h('div', { className: 'soulheart-message soulheart-message-error' },
                  h('div', null, t('source.settingsInvalid')),
                  h('div', { className: 'soulheart-actions' },
                    h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: resetSettings, disabled }, t('source.resetSettings'))))
              : null,
            h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-source-path' }, t('source.pathLabel')),
            h('input', {
              id: 'soulheart-source-path', className: 'soulheart-input', type: 'text', value: pathInput,
              placeholder: t('source.pathPlaceholder'), disabled: busy,
              onChange: (event) => { setPathInput(event.target.value); setActionError(''); setMessage(''); },
              spellCheck: false, autoComplete: 'off',
            }),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', onClick: selectSource, disabled }, t('source.useExisting')),
              source?.basis === 'configured'
                ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: clearSource, disabled }, t('source.clear'))
                : null),
            h('p', { className: 'soulheart-source-copy' }, t('source.savedHint'))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, t('source.newTitle')),
            h('p', { className: 'soulheart-source-copy' }, t('source.newHint')),
            h('p', { className: 'soulheart-source-copy' }, t('source.templateHint')),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', onClick: createTemplate, disabled }, t('source.createTemplate'))),
            h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-import-file' }, t('source.importHint')),
            h('input', {
              key: fileInputKey, id: 'soulheart-import-file', type: 'file', accept: '.json,application/json',
              className: 'soulheart-file-input', disabled: busy,
              onChange: async (event) => {
                const file = event.target.files && event.target.files[0];
                if (!file) { setImportFile(null); return; }
                if (file.size > 1024 * 1024) {
                  setImportFile(null); setActionError(actionErrorText('import-too-large')); return;
                }
                try {
                  setImportFile({ name: file.name, size: file.size, text: await file.text() });
                  setActionError(''); setMessage('');
                } catch {
                  setImportFile(null); setActionError(actionErrorText('unreadable'));
                }
              },
            }),
            importFile ? h('p', { className: 'soulheart-file-selected' },
              t('source.importSelected', { name: importFile.name, size: importFile.size })) : null,
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', onClick: importSelected, disabled }, t('source.importButton')))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, t('source.migrationTitle')),
            h('p', { className: 'soulheart-source-copy' }, t('source.migrationHint')),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', onClick: previewMigration, disabled }, t('source.previewMigration')),
              migration?.status === 'ready'
                ? h('button', { type: 'button', className: 'soulheart-button', onClick: applyMigration, disabled }, t('source.applyMigration'))
                : null),
            migrationText ? h('div', { className: 'soulheart-migration-note', role: 'status' }, migrationText) : null),
          source ? h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, t('source.backupsTitle')),
            h('p', { className: 'soulheart-source-copy' }, t('source.backupsHint')),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', onClick: reloadBackups, disabled }, t('source.loadBackups'))),
            backups.length === 0
              ? h('p', { className: 'soulheart-source-copy' }, t('source.noBackups'))
              : backups.map((backup) => h('div', { key: backup.name, className: 'soulheart-backup-row' },
                  h('span', { className: 'soulheart-backup-name' }, backup.name),
                  h('button', {
                    type: 'button', className: 'soulheart-button soulheart-button-quiet',
                    onClick: () => restoreBackup(backup.name), disabled,
                  }, t('source.restore'))))) : null),
        h('p', { className: 'soulheart-source-footnote' }, t('source.savedHint')));
    }

    function ChangeHistory({ t, changes, historyWarning, historyWarnings, call, onSnapshot }) {
      const [confirmId, setConfirmId] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [message, setMessage] = React.useState('');
      const [resetConfirm, setResetConfirm] = React.useState(false);
      const [clearConfirm, setClearConfirm] = React.useState(false);
      if (!Array.isArray(changes)) return null;

      function planStatus(plan) {
        if (plan.status === 'previewed') return plan.expired ? t('start.changeStatusExpired') : t('start.changeStatusPreviewed');
        if (plan.status === 'applied') return t('start.changeStatusApplied');
        if (plan.status === 'undone') return t('start.changeStatusUndone');
        if (plan.status === 'undo-partial') return t('start.changeStatusPartial');
        return plan.status;
      }

      function domainLabel(domain) {
        if (domain === 'setup') return t('start.historyDomainSetup');
        if (domain === 'schedule') return t('start.historyDomainSchedule');
        if (domain === 'daily') return t('start.historyDomainDaily');
        return domain || '';
      }

      function historyOperationFailure(value) {
        const reason = value?.code || t('error.generic');
        const changed = (value?.changedDomains ?? []).map(domainLabel).join('、') || '—';
        const notAttempted = (value?.notAttemptedDomains ?? []).map(domainLabel).join('、') || '—';
        const failureStage = value?.failureStage ?? value?.stage;
        if (value?.code === 'history-reset-conflict'
          || ['pending-invalid', 'recovery-conflict', 'epoch-conflict', 'recovery-missing', 'retained-verify'].includes(failureStage)) {
          return t('start.historyResetNeedsInspection', { reason, changed, notAttempted });
        }
        if (value?.stage === 'preflight') return t('start.historyPreflightFailed', { reason });
        if (value?.changedFiles === true) {
          return t('start.historyPartialFailed', { changed, notAttempted, reason });
        }
        if (value?.stage === 'execute' && value?.changedFiles === false) {
          return t('start.historyExecuteFailedNoChange', { reason });
        }
        return null;
      }

      async function undoChange(planId) {
        if (busy) return;
        setBusy(true); setError(''); setMessage('');
        try {
          const value = await call('changes.undo', { planId, confirm: true });
          if (!value?.ok) {
            setError(t('start.changeUndoFailed', { reason: value?.code || t('error.generic') }));
            return;
          }
          const snapshot = await call('snapshot');
          onSnapshot(snapshot);
          setConfirmId(null);
          setMessage(t('start.changeUndoDone'));
        } catch (err) {
          setError(t('start.changeUndoFailed', { reason: err instanceof Error ? err.message : String(err) }));
        } finally {
          setBusy(false);
        }
      }

      async function resetHistory() {
        if (busy) return;
        setBusy(true); setError(''); setMessage('');
        let value;
        try {
          value = await call('changes.resetHistory', { confirm: true });
        } catch (err) {
          setError(t('start.historyResetFailed', { reason: err instanceof Error ? err.message : String(err) }));
          setBusy(false);
          return;
        }
        let operationError = '';
        let successMessage = '';
        if (!value?.ok) operationError = historyOperationFailure(value) || t('start.historyResetFailed', { reason: value?.code || t('error.generic') });
        else { setResetConfirm(false); successMessage = t('start.historyResetDone'); }
        if (operationError) setError(operationError); else setMessage(successMessage);
        try {
          const snapshot = await call('snapshot');
          onSnapshot(snapshot);
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          const suffix = operationError
            ? t('start.historyRefreshAfterFailure', { reason })
            : t('start.historyRefreshAfterSuccess', { reason });
          setError(operationError ? `${operationError} ${suffix}` : suffix);
        } finally {
          setBusy(false);
        }
      }

      async function clearHistory() {
        if (busy) return;
        setBusy(true); setError(''); setMessage('');
        let value;
        try {
          value = await call('changes.clearHistory', { confirm: true });
        } catch (err) {
          setError(t('start.historyClearFailed', { reason: err instanceof Error ? err.message : String(err) }));
          setBusy(false);
          return;
        }
        let operationError = '';
        let successMessage = '';
        if (!value?.ok) operationError = historyOperationFailure(value) || t('start.historyClearFailed', { reason: value?.code || t('error.generic') });
        else { setClearConfirm(false); successMessage = t('start.historyClearDone'); }
        if (operationError) setError(operationError); else setMessage(successMessage);
        try {
          const snapshot = await call('snapshot');
          onSnapshot(snapshot);
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          const suffix = operationError
            ? t('start.historyRefreshAfterFailure', { reason })
            : t('start.historyRefreshAfterSuccess', { reason });
          setError(operationError ? `${operationError} ${suffix}` : suffix);
        } finally {
          setBusy(false);
        }
      }

      const recent = changes.slice(0, 5);
      const warningsList = Array.isArray(historyWarnings) && historyWarnings.length > 0
        ? historyWarnings
        : historyWarning ? [{ domain: null, kind: 'legacy', code: historyWarning }] : [];
      const isEpochWarning = (code) => code === 'history-epoch-invalid' || code === 'history-epoch-unreadable' || code === 'history-epoch-unresolved';
      const isHistoryWriteWarning = (code) => code === 'history-write-failed' || code === 'history-clear-failed' || code === 'history-reset-failed';
      const hasEpochWarning = warningsList.some((warning) => isEpochWarning(warning.code));
      const hasPendingInvalidWarning = warningsList.some((warning) => warning.code === 'history-reset-pending-invalid');
      const hasReadProblem = warningsList.some((warning) => !isHistoryWriteWarning(warning.code));
      const hasReadDamage = warningsList.some((warning) => !isEpochWarning(warning.code) && !isHistoryWriteWarning(warning.code));
      const showHistoryReset = hasReadDamage && !hasEpochWarning && !hasPendingInvalidWarning;
      const showHistoryClear = changes.some((plan) => plan.status !== 'previewed') && !hasReadProblem;
      return h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('start.changeTitle')),
        warningsList.length > 0 ? h('div', { className: 'soulheart-migration-note', role: 'alert' },
          ...warningsList.map((warning) => h('div', { key: `${warning.domain ?? ''}:${warning.kind ?? ''}:${warning.code}` },
            `${warning.domain ? `${domainLabel(warning.domain)}：` : ''}${t(warning.code === 'history-write-failed'
              ? 'start.historyWarning'
              : isHistoryWriteWarning(warning.code) ? 'start.historyActionWarning'
                : warning.code === 'history-reset-pending-invalid' ? 'start.historyResetPendingInvalid'
                  : warning.code === 'history-reset-incomplete' ? 'start.historyResetIncomplete'
                    : isEpochWarning(warning.code) ? 'start.historyEpochBroken' : 'start.historyCorrupt')}`)),
          showHistoryReset
            ? h('div', { className: 'soulheart-actions' },
                resetConfirm ? h('span', { className: 'soulheart-source-copy' }, t('start.historyResetConfirm')) : null,
                resetConfirm
                  ? h('button', { type: 'button', className: 'soulheart-button', onClick: resetHistory, disabled: busy }, t('start.historyResetConfirmYes'))
                  : h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => { setResetConfirm(true); setError(''); setMessage(''); }, disabled: busy }, t('start.historyReset')),
                resetConfirm
                  ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => setResetConfirm(false), disabled: busy }, t('start.historyResetCancel'))
                  : null)
            : null)
        : null,
        message ? h('div', { className: 'soulheart-migration-note', role: 'status' }, message) : null,
        error ? h('div', { className: 'soulheart-migration-note', role: 'alert' }, error) : null,
        recent.length === 0
          ? h('p', { className: 'soulheart-source-copy' }, t('start.changeEmpty'))
          : h('ul', { className: 'soulheart-list' }, ...recent.map((plan) => {
              const kind = plan.kind === 'update-schedule'
                ? t('start.changeSchedule')
                : plan.kind === 'update-daily-plan' ? t('start.changeDaily') : t('start.changeInitialize');
              const detail = plan.kind === 'update-schedule'
                ? `${plan.before.sleep_at}–${plan.before.wake_at} → ${plan.after.sleep_at}–${plan.after.wake_at}`
                : plan.kind === 'update-daily-plan'
                  ? `${JSON.stringify(plan.before)} → ${JSON.stringify(plan.after)}`
                  : (String(plan.targetPath ?? '').split(/[\\/]/).filter(Boolean).pop() || '');
              const confirming = confirmId === plan.planId;
              return h('li', { key: plan.planId },
                `${kind} · ${detail} · ${planStatus(plan)}`,
                plan.status === 'applied'
                  ? h('div', { className: 'soulheart-actions' },
                      confirming ? h('span', { className: 'soulheart-source-copy' }, t('start.changeUndoConfirm')) : null,
                      confirming
                        ? h('button', { type: 'button', className: 'soulheart-button', onClick: () => undoChange(plan.planId), disabled: busy }, t('start.changeUndoConfirmYes'))
                        : h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => { setError(''); setMessage(''); setConfirmId(plan.planId); }, disabled: busy }, t('start.changeUndo')),
                      confirming
                        ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => setConfirmId(null), disabled: busy }, t('start.changeUndoCancel'))
                        : null)
                  : null);
            })),
        showHistoryClear
          ? h('div', { className: 'soulheart-actions' },
              clearConfirm ? h('span', { className: 'soulheart-source-copy' }, t('start.historyClearConfirm')) : null,
              clearConfirm
                ? h('button', { type: 'button', className: 'soulheart-button', onClick: clearHistory, disabled: busy }, t('start.historyClearConfirmYes'))
                : h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => { setClearConfirm(true); setError(''); setMessage(''); }, disabled: busy }, t('start.historyClear')),
              clearConfirm
                ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => setClearConfirm(false), disabled: busy }, t('start.historyClearCancel'))
                : null)
          : null);
    }

    function routineDisplayTime(value) {
      return String(value ?? '').replace('T', ' ').replace(/(\d{2}:\d{2}):\d{2}$/, '$1');
    }

    function routineOffsetLabel(minutes) {
      const sign = minutes >= 0 ? '+' : '-';
      const absolute = Math.abs(minutes);
      return `UTC${sign}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`;
    }

    function routineDetectZone() {
      try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'; } catch { return 'Asia/Shanghai'; }
    }

    function routineErrorText(t, value) {
      const code = value && typeof value === 'object' && typeof value.code === 'string' ? value.code : 'generic';
      const known = {
        'invalid-equal-sleep-wake': 'routine.errorEqual', 'invalid-timezone': 'routine.errorZone',
        'invalid-sleep-time': 'routine.errorTime', 'invalid-wake-time': 'routine.errorTime',
        'invalid-clock-in-request': 'routine.errorTime', 'plan-expired': 'routine.errorExpired',
        'stale-plan': 'routine.errorStale', 'state-changed': 'routine.errorStale',
        'routine-override-time-gap': 'routine.errorGap', 'routine-override-time-ambiguous': 'routine.errorAmbiguous',
        'missing-current-routine-config': 'routine.errorMissing', 'legacy-rhythm-unavailable': 'routine.errorLegacy',
        'routine-config-exists': 'routine.errorExists', 'routine-write-failed': 'routine.errorWrite',
        'undo-write-failed': 'routine.errorWrite', 'routine-verify-failed': 'routine.errorWrite',
        'undo-verify-failed': 'routine.errorWrite', 'search-limited': 'routine.errorSearchLimited',
        'windows-overlap': 'routine.errorOverlap',
      };
      const key = known[code] ?? 'routine.errorGeneric';
      return t(key, { reason: code });
    }

    const AHEART_REASONS = new Set([
      'not-authorized', 'authorization-paused', 'configuration-changed', 'routine-config-unavailable',
      'routine-config-missing', 'routine-config-invalid', 'routine-config-unreadable', 'authorization-revoked',
      'activation-not-registered', 'activation-registration-mismatch', 'activation-state-mismatch',
      'session-missing', 'session-check-failed', 'session-unavailable', 'session-validator-unavailable',
      'session-store-unavailable', 'timer-not-armed', 'timer-unavailable', 'timer-schedule-failed',
      'timer-arm-failed', 'ledger-invalid', 'allowed', 'overdue', 'quiet-window', 'stale-callback',
      'config-changed', 'session-mismatch',
      'host-authorization-without-ledger', 'host-authorization-check-failed',
      'host-authorization-revoke-failed', 'session-check-mismatch',
    ]);

    function heartbeatReasonText(t, reason) {
      if (!reason) return '';
      if (AHEART_REASONS.has(reason)) return t(`routine.aheart.reason.${reason}`);
      if (String(reason).startsWith('timer-arm-failed')) return t('routine.aheart.reason.timer-arm-failed');
      return t('routine.aheart.reason.generic', { reason: String(reason) });
    }

    function heartbeatTimeText(value) {
      if (!Number.isFinite(value)) return '—';
      try { return new Date(value).toLocaleString(); } catch { return String(value); }
    }

    function dynamicDraftFromPlan(plan) {
      return {
        baseMinutes: String(plan?.baseMinutes ?? 60), minMinutes: String(plan?.minMinutes ?? 40),
        maxMinutes: String(plan?.maxMinutes ?? 90), randomMaxMinutes: String(plan?.randomMaxMinutes ?? 10),
        routineOffsetMinutes: String(plan?.routineOffsetMinutes ?? 0),
        personaOffsetMinutes: String(plan?.personaOffsetMinutes ?? 0),
        stateEnabled: plan?.stateRule?.enabled === true,
        stateDirection: plan?.stateRule?.direction === 'later' ? 'later' : 'earlier',
        stateMaxMinutes: String(plan?.stateRule?.maxMinutes ?? 10),
        pauseDuringSleep: plan?.pauseDuringSleep !== false,
        label: String(plan?.label ?? ''),
      };
    }

    function dynamicPlanFromDraft(draft) {
      const numberOrNaN = (value) => (String(value).trim() === '' ? NaN : Number(value));
      return {
        baseMinutes: numberOrNaN(draft.baseMinutes), minMinutes: numberOrNaN(draft.minMinutes),
        maxMinutes: numberOrNaN(draft.maxMinutes), randomMaxMinutes: numberOrNaN(draft.randomMaxMinutes),
        routineOffsetMinutes: numberOrNaN(draft.routineOffsetMinutes),
        personaOffsetMinutes: numberOrNaN(draft.personaOffsetMinutes),
        stateRule: draft.stateEnabled
          ? { enabled: true, direction: draft.stateDirection === 'later' ? 'later' : 'earlier', maxMinutes: numberOrNaN(draft.stateMaxMinutes), dimension: 'energy' }
          : { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' },
        pauseDuringSleep: draft.pauseDuringSleep === true, label: draft.label ?? '',
      };
    }

    function RoutinePanel({ t, data, loading, error, call, onSnapshot }) {
      const routine = data?.routine;
      const heartbeat = data?.heartbeatRuntime;
      const config = routine?.config;
      const [requestText, setRequestText] = React.useState('');
      const [zone, setZone] = React.useState(config?.timeZone || routineDetectZone());
      const [sleepAt, setSleepAt] = React.useState(config?.sleepAt || '23:00');
      const [wakeAt, setWakeAt] = React.useState(config?.wakeAt || '07:00');
      const [intervalText, setIntervalText] = React.useState(String(config?.preview?.intervalMinutes ?? 60));
      const [anchorLocalTime, setAnchorLocalTime] = React.useState(config?.preview?.anchorLocalTime || '22:30');
      const [plan, setPlan] = React.useState(null);
      const [undoId, setUndoId] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [message, setMessage] = React.useState('');
      const [actionError, setActionError] = React.useState('');
      const [heartbeatSession, setHeartbeatSession] = React.useState('');
      const [heartbeatInterval, setHeartbeatInterval] = React.useState('');
      const [heartbeatConfirm, setHeartbeatConfirm] = React.useState(null);
      const [dynamicDraft, setDynamicDraft] = React.useState(() => dynamicDraftFromPlan(heartbeat?.dynamic?.plan));
      const [dynamicPreview, setDynamicPreview] = React.useState(null);
      const [dynamicConfirm, setDynamicConfirm] = React.useState('');
      const [oneShotDelta, setOneShotDelta] = React.useState('10');
      const [oneShotValidFor, setOneShotValidFor] = React.useState('240');
      const [oneShotProposal, setOneShotProposal] = React.useState(null);
      const busyNow = busy || loading;
      const exampleText = '以后 23 点睡，早上 7 点起，今晚临时改成凌晨 1 点到 9 点';

      React.useEffect(() => {
        if (!config) return;
        setZone(config.timeZone);
        setSleepAt(config.sleepAt);
        setWakeAt(config.wakeAt);
        setIntervalText(String(config.preview?.intervalMinutes ?? 60));
        setAnchorLocalTime(config.preview?.anchorLocalTime || '22:30');
        setPlan(null);
        setUndoId(null);
        setHeartbeatConfirm(null);
        setDynamicPreview(null);
        setDynamicConfirm('');
        setOneShotProposal(null);
      }, [config?.revision]);

      React.useEffect(() => {
        setDynamicDraft(dynamicDraftFromPlan(heartbeat?.dynamic?.plan));
        setDynamicPreview(null);
        setDynamicConfirm('');
        setOneShotProposal(null);
      }, [heartbeat?.dynamic?.revision]);

      function invalidatePreview(showNotice = false) {
        if (!plan) return;
        setPlan(null); setUndoId(null);
        if (showNotice) { setMessage(t('routine.previewInvalidated')); setActionError(''); }
      }

      const editValue = (setter) => (event) => {
        setter(event.target.value);
        invalidatePreview(true);
      };

      async function run(task) {
        if (busyNow) return;
        setBusy(true); setMessage(''); setActionError('');
        try { await task(); } catch (err) {
          setActionError(t('routine.errorGeneric', { reason: err instanceof Error ? err.message : String(err) }));
        } finally { setBusy(false); }
      }

      async function refreshAfterOperation() {
        try {
          const snapshot = await call('snapshot');
          onSnapshot(snapshot);
        } catch (err) {
          setActionError(t('routine.refreshFailed', { reason: err instanceof Error ? err.message : String(err) }));
        }
      }

      async function refreshRead() {
        await run(async () => {
          const snapshot = await call('snapshot');
          onSnapshot(snapshot);
          setMessage(t('routine.refreshed'));
        });
      }

      async function previewFromText() {
        invalidatePreview(false);
        if (!requestText.trim()) { setMessage(''); setActionError(t('routine.errorEmpty')); return; }
        await run(async () => {
          const value = await call('routine.previewText', {
            request: requestText.trim(), ...(zone.trim() ? { timeZone: zone.trim() } : {}),
          });
          if (!value?.ok) { setActionError(routineErrorText(t, value)); return; }
          setPlan(value.plan); setUndoId(null); setMessage(t('routine.previewReady'));
        });
      }

      async function previewFromFields() {
        invalidatePreview(false);
        await run(async () => {
          const value = await call('routine.preview', {
            timeZone: zone.trim(), sleepAt: sleepAt.trim(), wakeAt: wakeAt.trim(),
            preview: { intervalMinutes: Number(intervalText), anchorLocalTime: anchorLocalTime.trim() },
          });
          if (!value?.ok) { setActionError(routineErrorText(t, value)); return; }
          setPlan(value.plan); setUndoId(null); setMessage(t('routine.previewReady'));
        });
      }

      async function previewMigration() {
        invalidatePreview(false);
        await run(async () => {
          const value = await call('routine.migrationPreview', { timeZone: zone.trim() });
          if (!value?.ok) { setActionError(routineErrorText(t, value)); return; }
          setPlan(value.plan); setUndoId(null); setMessage(t('routine.previewReady'));
        });
      }

      async function confirmSave() {
        if (!plan) return;
        await run(async () => {
          const value = await call('routine.apply', { planId: plan.planId, confirm: true });
          if (!value?.ok) {
            setActionError(routineErrorText(t, value));
            if (value?.code === 'plan-expired' || value?.code === 'plan-not-available' || value?.code === 'stale-plan') setPlan(null);
            await refreshAfterOperation();
            return;
          }
          setPlan(null); setMessage(t('routine.saved'));
          await refreshAfterOperation();
        });
      }

      async function cancelPreview() {
        if (!plan) return;
        await run(async () => {
          const value = await call('routine.cancel', { planId: plan.planId });
          if (!value?.ok) {
            setActionError(routineErrorText(t, value));
            await refreshAfterOperation();
            return;
          }
          setPlan(null); setMessage(t('routine.cancelled'));
          await refreshAfterOperation();
        });
      }

      async function undoPlan(planId) {
        await run(async () => {
          const value = await call('routine.undo', { planId, confirm: true });
          if (!value?.ok) {
            setActionError(t('routine.undoFailed', { reason: routineErrorText(t, value) }));
            await refreshAfterOperation();
            return;
          }
          setUndoId(null); setMessage(t('routine.undone'));
          await refreshAfterOperation();
        });
      }

      const heartbeatSessions = Array.isArray(heartbeat?.sessions) ? heartbeat.sessions : [];
      const heartbeatSessionChoice = heartbeatSessions.some((entry) => entry.id === heartbeatSession)
        ? heartbeatSession
        : heartbeatSessions.some((entry) => entry.id === heartbeat?.authorization?.sessionId)
          ? heartbeat.authorization.sessionId
          : (heartbeatSessions[0]?.id ?? '');
      const heartbeatIntervalChoice = heartbeatInterval
        || String(heartbeat?.authorization?.intervalMinutes ?? heartbeat?.config?.previewIntervalMinutes ?? 60);

      async function heartbeatAction(method, payload, successKey) {
        await run(async () => {
          const value = await call(`heartbeat.${method}`, { ...payload, confirm: true });
          if (!value?.ok) {
            setActionError(t('routine.aheart.error', { reason: heartbeatReasonText(t, value?.code) }));
            setHeartbeatConfirm(null);
            setDynamicConfirm('');
            setOneShotProposal(null);
            await refreshAfterOperation();
            return;
          }
          setHeartbeatConfirm(null);
          setDynamicConfirm('');
          setOneShotProposal(null);
          setMessage(t(successKey));
          await refreshAfterOperation();
        });
      }

      function editDynamicField(key) {
        return (event) => {
          setDynamicDraft((previous) => ({
            ...previous, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value,
          }));
          setDynamicPreview(null);
          setDynamicConfirm('');
          setActionError('');
          setMessage('');
        };
      }

      async function previewDynamicPlan() {
        await run(async () => {
          const value = await call('heartbeat.dynamicPreview', { plan: dynamicPlanFromDraft(dynamicDraft) });
          if (!value?.ok) {
            setDynamicPreview(null);
            setActionError(t('routine.aheart.dynamic.error', { reason: heartbeatReasonText(t, value?.code) }));
            return;
          }
          setDynamicPreview(value);
          setActionError(''); setMessage('');
        });
      }

      async function saveDynamicPreview() {
        if (!dynamicPreview) return;
        await run(async () => {
          const value = await call('heartbeat.dynamicSave', {
            previewId: dynamicPreview.previewId, confirmationToken: dynamicPreview.confirmationToken, confirm: true,
          });
          if (!value?.ok) {
            setActionError(t('routine.aheart.dynamic.error', { reason: heartbeatReasonText(t, value?.code) }));
            if (['preview-expired', 'preview-not-found', 'stale-preview', 'preview-token-mismatch'].includes(value?.code)) setDynamicPreview(null);
            await refreshAfterOperation();
            return;
          }
          setDynamicPreview(null);
          setDynamicConfirm('');
          setMessage(t('routine.aheart.dynamic.saved'));
          await refreshAfterOperation();
        });
      }

      async function previewOneShot() {
        await run(async () => {
          const value = await call('heartbeat.dynamicOneShotPreview', {
            deltaMinutes: Number(oneShotDelta), expiresInMinutes: Number(oneShotValidFor),
          });
          if (!value?.ok) {
            setOneShotProposal(null);
            setActionError(t('routine.aheart.dynamic.error', { reason: heartbeatReasonText(t, value?.code) }));
            return;
          }
          setOneShotProposal(value);
          setActionError(''); setMessage('');
        });
      }

      async function acceptOneShot() {
        if (!oneShotProposal) return;
        await run(async () => {
          const value = await call('heartbeat.dynamicOneShotAccept', {
            proposalId: oneShotProposal.proposalId, confirmationToken: oneShotProposal.confirmationToken, confirm: true,
          });
          if (!value?.ok) {
            setActionError(t('routine.aheart.dynamic.error', { reason: heartbeatReasonText(t, value?.code) }));
            await refreshAfterOperation();
            return;
          }
          setOneShotProposal(null);
          setMessage(t('routine.aheart.dynamic.oneShotAccepted'));
          await refreshAfterOperation();
        });
      }

      async function rejectOneShot() {
        if (!oneShotProposal) return;
        await run(async () => {
          const value = await call('heartbeat.dynamicOneShotReject', { proposalId: oneShotProposal.proposalId });
          if (!value?.ok) {
            setActionError(t('routine.aheart.dynamic.error', { reason: heartbeatReasonText(t, value?.code) }));
            return;
          }
          setOneShotProposal(null);
          setMessage(t('routine.aheart.dynamic.oneShotRejected'));
        });
      }

      async function closeOneShot() {
        await run(async () => {
          const value = await call('heartbeat.dynamicOneShotClose', { confirm: true });
          if (!value?.ok) {
            setActionError(t('routine.aheart.dynamic.error', { reason: heartbeatReasonText(t, value?.code) }));
            await refreshAfterOperation();
            return;
          }
          setOneShotProposal(null);
          setMessage(t('routine.aheart.dynamic.oneShotClosed'));
          await refreshAfterOperation();
        });
      }

      function reviewHeartbeatAuthorize() {
        const intervalMinutes = Number(heartbeatIntervalChoice);
        if (!heartbeatSessionChoice) {
          setActionError(t('routine.aheart.noSessions'));
          setMessage('');
          return;
        }
        if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440) {
          setActionError(t('routine.aheart.intervalInvalid'));
          setMessage('');
          return;
        }
        setActionError('');
        setMessage('');
        setHeartbeatConfirm({ kind: 'authorize', sessionId: heartbeatSessionChoice, intervalMinutes });
      }

      function reviewHeartbeatCancel() {
        setActionError('');
        setMessage('');
        setHeartbeatConfirm({ kind: 'cancel' });
      }

      const status = routine?.status ?? 'unavailable';
      const phaseLabel = (preview) => t(preview?.phase === 'sleep-window' ? 'routine.phaseSleep' : 'routine.phaseAwake');
      const sourceLabel = (source) => t(`routine.source.${source}`);
      const windowSource = (source) => t(source === 'override' ? 'routine.window.override' : 'routine.window.profile');
      const crossLabel = (cross) => t(cross ? 'routine.crossDay' : 'routine.sameDay');
      const overridesText = (preview) => (preview?.overrides?.length > 0
        ? preview.overrides.map((entry) => t('routine.overrideLine', {
            start: routineDisplayTime(entry.startLocal), end: routineDisplayTime(entry.endLocal), date: entry.windowStartDate,
          })).join('；')
        : t('routine.previewNoOverride'));
      const lines = [];
      if (message) lines.push(h('div', { key: 'message', className: 'soulheart-message soulheart-message-ok', role: 'status' }, message));
      if (actionError) lines.push(h('div', { key: 'error', className: 'soulheart-message soulheart-message-error', role: 'alert' }, actionError));
      const panelProps = {
        className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-routine',
        'aria-labelledby': 'soulheart-tab-button-routine',
      };
      if (!routine) {
        return h('div', panelProps,
          h('div', { className: 'soulheart-section-head' },
            h('h2', { className: 'soulheart-section-title' }, t('routine.title')),
            h('p', { className: 'soulheart-section-sub' }, t('routine.subtitle'))),
          ...lines,
          h('section', { className: 'soulheart-source-card' }, t('routine.unavailable')));
      }

      const sectionHead = h('div', { className: 'soulheart-section-head' },
        h('h2', { className: 'soulheart-section-title' }, t('routine.title')),
        h('p', { className: 'soulheart-section-sub' }, t('routine.subtitle')));

      const currentCard = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, `${t('routine.statusLabel')}: ${t(`routine.status.${status}`)}`),
        status === 'valid' && config
          ? h('p', { className: 'soulheart-source-copy' }, t('routine.savedIntro', {
              sleep: config.sleepAt, wake: config.wakeAt, cross: crossLabel(config.wakeAt < config.sleepAt), zone: config.timeZone,
            }))
          : status === 'invalid'
            ? h('p', { className: 'soulheart-source-copy' }, t('routine.invalidConfig', { reason: routine.code || 'invalid' }))
            : status === 'unreadable'
              ? h('p', { className: 'soulheart-source-copy' }, t('routine.unreadableConfig', { reason: routine.code || 'unreadable' }))
              : h('p', { className: 'soulheart-source-copy' }, t('routine.noConfig')),
        routine.targetPath ? h('p', { className: 'soulheart-source-current-path' }, routine.targetPath) : null,
        h('p', { className: 'soulheart-source-copy' }, t('routine.heartbeatOff')),
        routine.heartbeat?.observed
          ? h('p', { className: 'soulheart-source-copy' }, t('routine.observedHeartbeat', {
              status: routine.heartbeat.observed.status,
              count: routine.heartbeat.observed.taskCount ?? '—',
            }))
          : null,
        h('div', { className: 'soulheart-actions' },
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: refreshRead, disabled: busyNow }, t('routine.refresh'))));

      let heartbeatCard;
      if (!heartbeat) {
        heartbeatCard = h('section', { className: 'soulheart-source-card', id: 'soulheart-a-heartbeat' },
          h('h3', { className: 'soulheart-source-title' }, t('routine.aheart.title')),
          h('p', { className: 'soulheart-source-copy' }, t('routine.aheart.unsupported')));
      } else {
        const hb = heartbeat;
        const hbState = hb.phase || 'needs-attention';
        const hbStateLabel = t(`routine.aheart.state.${hbState}`);
        const hbAuth = hb.authorization;
        const hbConfig = hb.config;
        const hbLines = [
          h('h3', { key: 'title', className: 'soulheart-source-title' }, t('routine.aheart.title')),
          h('p', { key: 'subtitle', className: 'soulheart-source-copy' }, t('routine.aheart.subtitle')),
          h('p', { key: 'state', className: 'soulheart-source-copy' }, t('routine.aheart.stateLine', {
            state: hbStateLabel, reason: heartbeatReasonText(t, hb.reason),
          })),
          hbConfig?.status === 'valid'
            ? h('p', { key: 'scope', className: 'soulheart-source-copy' }, t('routine.aheart.configScope', {
                zone: hbConfig.timeZone, sleep: hbConfig.sleepAt, wake: hbConfig.wakeAt,
              }))
            : null,
          hbAuth
            ? h('p', { key: 'auth', className: 'soulheart-source-copy' }, t('routine.aheart.authorization', {
                session: hbAuth.sessionId, interval: hbAuth.intervalMinutes,
                version: hbAuth.authorizationVersion, revision: String(hbAuth.configRevision ?? '').slice(0, 12),
              }))
            : null,
          h('p', { key: 'next', className: 'soulheart-source-copy' }, hb.nextDueAtUtcMs
            ? t('routine.aheart.nextDue', { time: heartbeatTimeText(hb.nextDueAtUtcMs) })
            : t('routine.aheart.noNextDue')),
          hb.timer?.cleanupError
            ? h('p', { key: 'cleanup', className: 'soulheart-message soulheart-message-error', role: 'alert' },
                t('routine.aheart.cleanupError', { error: hb.timer.cleanupError }))
            : null,
          hb.timer?.error
            ? h('p', { key: 'timer-error', className: 'soulheart-source-copy' },
                t('routine.aheart.reasonCode', { reason: heartbeatReasonText(t, hb.timer.error) }))
            : null,
          h('h4', { key: 'last-title', className: 'soulheart-source-title' }, t('routine.aheart.lastResultTitle')),
          hb.lastResult
            ? h('p', { key: 'last', className: 'soulheart-source-copy' }, t('routine.aheart.resultLine', {
                time: heartbeatTimeText(hb.lastResult.atUtcMs),
                outcome: t(`routine.aheart.outcome.${hb.lastResult.outcome}`),
                reason: heartbeatReasonText(t, hb.lastResult.reason),
              }))
            : h('p', { key: 'no-last', className: 'soulheart-source-copy' }, t('routine.aheart.noResult')),
        ];

        if (heartbeatConfirm?.kind === 'authorize') {
          hbLines.push(
            h('p', { key: 'authorize-explain', className: 'soulheart-source-copy' }, t('routine.aheart.authorizeExplain', {
              session: heartbeatConfirm.sessionId, interval: heartbeatConfirm.intervalMinutes,
            })),
            h('div', { key: 'authorize-actions', className: 'soulheart-actions' },
              h('button', {
                type: 'button', className: 'soulheart-button', disabled: busyNow,
                onClick: () => heartbeatAction('authorize', {
                  sessionId: heartbeatConfirm.sessionId, intervalMinutes: heartbeatConfirm.intervalMinutes,
                }, 'routine.aheart.authorized'),
              }, t('routine.aheart.confirmAuthorize')),
              h('button', {
                type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busyNow,
                onClick: () => setHeartbeatConfirm(null),
              }, t('routine.aheart.back'))));
        } else if (heartbeatConfirm?.kind === 'cancel') {
          hbLines.push(
            h('p', { key: 'cancel-explain', className: 'soulheart-source-copy' }, t('routine.aheart.cancelExplain')),
            h('div', { key: 'cancel-actions', className: 'soulheart-actions' },
              h('button', {
                type: 'button', className: 'soulheart-button', disabled: busyNow,
                onClick: () => heartbeatAction('cancel', {}, 'routine.aheart.cancelledMsg'),
              }, t('routine.aheart.confirmCancel')),
              h('button', {
                type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busyNow,
                onClick: () => setHeartbeatConfirm(null),
              }, t('routine.aheart.back'))));
        } else {
          const hbActions = [];
          if (hb.phase === 'active' || (hb.phase === 'needs-attention' && hb.capabilities?.canPause)) {
            hbActions.push(h('button', {
              key: 'pause', type: 'button', className: 'soulheart-button', disabled: busyNow,
              onClick: () => heartbeatAction('pause', {}, 'routine.aheart.pausedMsg'),
            }, t('routine.aheart.pause')));
          }
          if (hb.phase === 'paused' && hb.capabilities?.canResume) {
            hbActions.push(h('button', {
              key: 'resume', type: 'button', className: 'soulheart-button', disabled: busyNow,
              onClick: () => heartbeatAction('resume', {}, 'routine.aheart.resumedMsg'),
            }, t('routine.aheart.resume')));
          }
          if (hb.capabilities?.canCancel) {
            hbActions.push(h('button', {
              key: 'cancel', type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busyNow,
              onClick: reviewHeartbeatCancel,
            }, t('routine.aheart.cancelAuthorization')));
          }
          if (hbActions.length > 0) hbLines.push(h('div', { key: 'actions', className: 'soulheart-actions' }, ...hbActions));

          if (hb.capabilities?.canAuthorize && !(hb.phase === 'paused' && hb.capabilities?.canResume)) {
            const sessionOptions = heartbeatSessions.length > 0
              ? heartbeatSessions.map((entry) => {
                  const kind = entry.live === true ? 'live' : (entry.persisted === true ? 'persisted' : 'unknown');
                  return h('option', { key: entry.id, value: entry.id }, t('routine.aheart.sessionOption', {
                    id: entry.id, kind: t(`routine.aheart.session${kind === 'live' ? 'Live' : (kind === 'persisted' ? 'Persisted' : 'Unknown')}`),
                  }));
                })
              : [h('option', { key: 'none', value: '' }, t('routine.aheart.noSessions'))];
            hbLines.push(
              h('label', { key: 'session-label', className: 'soulheart-field-label', htmlFor: 'soulheart-aheart-session' }, t('routine.aheart.sessionLabel')),
              h('select', {
                key: 'session', id: 'soulheart-aheart-session', className: 'soulheart-input',
                value: heartbeatSessionChoice, disabled: busyNow || heartbeatSessions.length === 0,
                onChange: (event) => { setHeartbeatSession(event.target.value); setHeartbeatConfirm(null); },
              }, ...sessionOptions),
              h('p', { key: 'session-hint', className: 'soulheart-source-copy' }, t('routine.aheart.sessionHint')),
              h('label', { key: 'interval-label', className: 'soulheart-field-label', htmlFor: 'soulheart-aheart-interval' }, t('routine.aheart.intervalLabel')),
              h('input', {
                key: 'interval', id: 'soulheart-aheart-interval', type: 'number', min: 1, max: 1440, step: 1,
                className: 'soulheart-input', value: heartbeatIntervalChoice, disabled: busyNow,
                onChange: (event) => { setHeartbeatInterval(event.target.value); setHeartbeatConfirm(null); },
              }),
              h('div', { key: 'authorize-start', className: 'soulheart-actions' },
                h('button', {
                  type: 'button', className: 'soulheart-button', disabled: busyNow || heartbeatSessions.length === 0,
                  onClick: reviewHeartbeatAuthorize,
                }, t('routine.aheart.authorize'))));
          }
        }
        if (hb.dynamic) {
          const dyn = hb.dynamic;
          const dynStateText = (p) => (p?.stateRule?.enabled
            ? t('routine.aheart.dynamic.stateOn', {
                direction: t(p.stateRule.direction === 'later' ? 'routine.aheart.dynamic.stateLater' : 'routine.aheart.dynamic.stateEarlier'),
                max: p.stateRule.maxMinutes,
              })
            : t('routine.aheart.dynamic.stateOff'));
          const dynSummary = (p, revision, proposed = false) => t(proposed ? 'routine.aheart.dynamic.proposedStatus' : 'routine.aheart.dynamic.savedStatus', {
            revision, base: p.baseMinutes, min: p.minMinutes, max: p.maxMinutes,
            random: p.randomMaxMinutes, routine: p.routineOffsetMinutes, persona: p.personaOffsetMinutes,
            state: dynStateText(p),
          });
          const signedMinutes = (value) => (Number(value) > 0 ? `+${value}` : String(value));
          const dv = dynamicPreview;
          hbLines.push(
            h('h4', { key: 'dynamic-title', className: 'soulheart-source-title' }, t('routine.aheart.dynamic.title')),
            h('p', { key: 'dynamic-subtitle', className: 'soulheart-source-copy' }, t('routine.aheart.dynamic.subtitle')),
            dyn.error
              ? h('p', { key: 'dynamic-error', className: 'soulheart-message soulheart-message-error', role: 'alert' },
                  t('routine.aheart.dynamic.error', { reason: dyn.error }))
              : null,
          );
          if (dyn.plan) {
            hbLines.push(h('p', { key: 'dynamic-saved', className: 'soulheart-source-copy' },
              dynSummary(dyn.plan, dyn.revision)));
          } else {
            hbLines.push(h('p', { key: 'dynamic-no-plan', className: 'soulheart-source-copy' }, t('routine.aheart.dynamic.noPlan')));
          }
          if (dyn.activePlan) {
            hbLines.push(h('p', { key: 'dynamic-active', className: 'soulheart-source-copy' },
              t('routine.aheart.dynamic.authorizedPlan', { revision: dyn.activePlanRevision, summary: dynSummary(dyn.activePlan, dyn.activePlanRevision) })));
          }
          if (dyn.savedButNotRunning) {
            hbLines.push(h('p', { key: 'dynamic-not-running', className: 'soulheart-source-copy' },
              t('routine.aheart.dynamic.savedNotRunning')));
          } else if (dyn.authorizedPlanMatchesSaved && dyn.plan && hb.mode === 'dynamic') {
            hbLines.push(h('p', { key: 'dynamic-running', className: 'soulheart-source-copy' },
              t('routine.aheart.dynamic.runningMatches')));
          }
          if (hb.mode === 'dynamic' && hb.authorization) {
            hbLines.push(h('p', { key: 'dynamic-auth', className: 'soulheart-source-copy' },
              t('routine.aheart.dynamic.authorization', {
                session: hb.authorization.sessionId,
                revision: hb.authorization.policy?.planRevision ?? '—',
                strategy: hb.authorization.policy?.strategyVersion ?? '—',
              })));
          }
          if (dyn.lastSchedule) {
            const schedule = dyn.lastSchedule;
            const b = schedule.breakdown ?? {};
            const reasons = schedule.reasons ?? {};
            hbLines.push(
              h('p', { key: 'dynamic-last-schedule', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.lastSchedule', { time: heartbeatTimeText(schedule.dueAtUtcMs), delay: schedule.delayMinutes })),
              h('p', { key: 'dynamic-breakdown', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.breakdown', {
                  base: b.baseMinutes, routine: b.routineOffsetMinutes, state: b.stateOffsetMinutes,
                  persona: b.personaOffsetMinutes, random: b.randomOffsetMinutes, delay: b.delayMinutes,
                  min: b.minMinutes, max: b.maxMinutes,
                })),
              h('p', { key: 'dynamic-reasons', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.reasonLine', {
                  state: reasons.state ?? '—', random: reasons.random ?? '—',
                  clamp: reasons.clamp ?? '—', sleep: reasons.sleep ?? '—',
                })),
            );
            if (schedule.sleepDeferredMs > 0) {
              hbLines.push(h('p', { key: 'dynamic-deferred', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.deferredLine', {
                  from: heartbeatTimeText(schedule.firstDueAtUtcMs),
                  to: heartbeatTimeText(schedule.dueAtUtcMs),
                })));
            }
          }
          if (dyn.oneShot && !dyn.oneShot.expired) {
            hbLines.push(h('p', { key: 'dynamic-oneshot-pending', className: 'soulheart-source-copy' },
              t('routine.aheart.dynamic.oneShotPending', {
                delta: signedMinutes(dyn.oneShot.deltaMinutes), expires: heartbeatTimeText(dyn.oneShot.expiresAtUtcMs),
              })),
              h('div', { key: 'dynamic-oneshot-close-row', className: 'soulheart-actions' },
                h('button', {
                  type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busyNow,
                  onClick: closeOneShot,
                }, t('routine.aheart.dynamic.oneShotClose'))));
          }
          if (dyn.lastOneShot) {
            hbLines.push(h('p', { key: 'dynamic-oneshot-last', className: 'soulheart-source-copy' },
              t('routine.aheart.dynamic.oneShotLast', {
                delta: signedMinutes(dyn.lastOneShot.deltaMinutes),
                outcome: t(`routine.aheart.dynamic.oneShotOutcome.${dyn.lastOneShot.outcome}`),
              })));
          }
          if (dyn.canUndo) {
            hbLines.push(h('div', { key: 'dynamic-undo', className: 'soulheart-actions' },
              h('button', {
                type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busyNow,
                onClick: () => heartbeatAction('dynamicUndo', {}, 'routine.aheart.dynamic.undone'),
              }, t('routine.aheart.dynamic.undo'))));
          }
          if (dynamicConfirm === 'authorize' && dyn.plan) {
            const dynamicSessionOptions = heartbeatSessions.length > 0
              ? heartbeatSessions.map((entry) => h('option', { key: entry.id, value: entry.id }, entry.id))
              : [h('option', { key: 'none', value: '' }, t('routine.aheart.noSessions'))];
            hbLines.push(
              h('p', { key: 'dynamic-auth-explain', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.authorizeExplain', { session: heartbeatSessionChoice || '—', revision: dyn.revision })),
              h('label', { key: 'dynamic-session-label', className: 'soulheart-field-label', htmlFor: 'soulheart-aheart-dynamic-session' },
                t('routine.aheart.sessionLabel')),
              h('select', {
                key: 'dynamic-session', id: 'soulheart-aheart-dynamic-session', className: 'soulheart-input',
                value: heartbeatSessionChoice, disabled: busyNow || heartbeatSessions.length === 0,
                onChange: (event) => { setHeartbeatSession(event.target.value); setHeartbeatConfirm(null); },
              }, ...dynamicSessionOptions),
              h('div', { key: 'dynamic-auth-actions', className: 'soulheart-actions' },
                h('button', {
                  type: 'button', className: 'soulheart-button', disabled: busyNow || !heartbeatSessionChoice,
                  onClick: () => heartbeatAction('dynamicAuthorize', {
                    sessionId: heartbeatSessionChoice, planRevision: dyn.revision,
                  }, 'routine.aheart.dynamic.authorizedMsg'),
                }, t('routine.aheart.dynamic.confirmAuthorize')),
                h('button', {
                  type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busyNow,
                  onClick: () => setDynamicConfirm(''),
                }, t('routine.aheart.back'))),
            );
          } else if (dyn.plan && !dyn.authorizedPlanMatchesSaved) {
            hbLines.push(h('div', { key: 'dynamic-auth-start', className: 'soulheart-actions' },
              h('button', {
                type: 'button', className: 'soulheart-button', disabled: busyNow,
                onClick: () => setDynamicConfirm('authorize'),
              }, t('routine.aheart.dynamic.authorize'))));
          }
          hbLines.push(h('p', { key: 'dynamic-fixed-hint', className: 'soulheart-source-copy' },
            t('routine.aheart.dynamic.switchFixedHint')));
          hbLines.push(h('h4', { key: 'dynamic-form-title', className: 'soulheart-source-title' },
            t('routine.aheart.dynamic.formTitle')));
          const dynamicNumberFields = [
            ['baseMinutes', 'routine.aheart.dynamic.baseLabel', 1, 1440],
            ['minMinutes', 'routine.aheart.dynamic.minLabel', 1, 1440],
            ['maxMinutes', 'routine.aheart.dynamic.maxLabel', 1, 1440],
            ['randomMaxMinutes', 'routine.aheart.dynamic.randomLabel', 0, 720],
            ['routineOffsetMinutes', 'routine.aheart.dynamic.routineLabel', -720, 720],
            ['personaOffsetMinutes', 'routine.aheart.dynamic.personaLabel', -720, 720],
          ];
          hbLines.push(h('div', { key: 'dynamic-number-fields', className: 'soulheart-two-col' },
            ...dynamicNumberFields.map(([key, labelKey, min, max]) => h('div', { key },
              h('label', { className: 'soulheart-field-label', htmlFor: `soulheart-aheart-dynamic-${key}` }, t(labelKey)),
              h('input', {
                id: `soulheart-aheart-dynamic-${key}`, type: 'number', step: 1, min, max,
                className: 'soulheart-input', value: dynamicDraft[key], disabled: busyNow,
                onChange: editDynamicField(key),
              })))));
          hbLines.push(
            h('div', { key: 'dynamic-state-fields' },
              h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-aheart-dynamic-stateEnabled' },
                h('input', {
                  id: 'soulheart-aheart-dynamic-stateEnabled', type: 'checkbox',
                  checked: dynamicDraft.stateEnabled, disabled: busyNow,
                  onChange: editDynamicField('stateEnabled'),
                }), ' ', t('routine.aheart.dynamic.stateEnable')),
              h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-aheart-dynamic-stateDirection' },
                t('routine.aheart.dynamic.stateDirection')),
              h('select', {
                id: 'soulheart-aheart-dynamic-stateDirection', className: 'soulheart-input',
                value: dynamicDraft.stateDirection, disabled: busyNow || !dynamicDraft.stateEnabled,
                onChange: editDynamicField('stateDirection'),
              },
                h('option', { value: 'earlier' }, t('routine.aheart.dynamic.stateEarlier')),
                h('option', { value: 'later' }, t('routine.aheart.dynamic.stateLater'))),
              h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-aheart-dynamic-stateMaxMinutes' },
                t('routine.aheart.dynamic.stateMaxLabel')),
              h('input', {
                id: 'soulheart-aheart-dynamic-stateMaxMinutes', type: 'number', step: 1, min: 0, max: 720,
                className: 'soulheart-input', value: dynamicDraft.stateMaxMinutes,
                disabled: busyNow || !dynamicDraft.stateEnabled, onChange: editDynamicField('stateMaxMinutes'),
              }),
              h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-aheart-dynamic-pauseDuringSleep' },
                h('input', {
                  id: 'soulheart-aheart-dynamic-pauseDuringSleep', type: 'checkbox',
                  checked: dynamicDraft.pauseDuringSleep, disabled: busyNow,
                  onChange: editDynamicField('pauseDuringSleep'),
                }), ' ', t('routine.aheart.dynamic.sleepPauseLabel'))),
            h('div', { key: 'dynamic-preview-start', className: 'soulheart-actions' },
              h('button', {
                type: 'button', className: 'soulheart-button', disabled: busyNow,
                onClick: previewDynamicPlan,
              }, t('routine.aheart.dynamic.preview'))),
          );
          if (dv) {
            const ex = dv.simulatedExample;
            const allowed = dv.allowedWindow ?? {};
            hbLines.push(
              h('h4', { key: 'dynamic-preview-title', className: 'soulheart-source-title' }, t('routine.aheart.dynamic.previewTitle')),
              h('p', { key: 'dynamic-preview-meta', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.previewMeta', {
                  zone: dv.timeZone, fastest: dv.fastestMinutes, slowest: dv.slowestMinutes,
                  expires: heartbeatTimeText(dv.expiresAtUtcMs),
                })),
              h('p', { key: 'dynamic-preview-bound', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.previewBound', {
                  min: dv.attainableDelayMinutes?.min, max: dv.attainableDelayMinutes?.max,
                  sleep: allowed.sleepAt ?? '—', wake: allowed.wakeAt ?? '—',
                  sleepText: t(allowed.pauseDuringSleep === false ? 'routine.aheart.dynamic.sleepOff' : 'routine.aheart.dynamic.sleepOn'),
                })),
              h('p', { key: 'dynamic-preview-original', className: 'soulheart-source-copy' },
                dv.originalPlan ? t('routine.aheart.dynamic.original', { summary: dynSummary(dv.originalPlan, dv.originalRevision) }) : t('routine.aheart.dynamic.noOriginal')),
              h('p', { key: 'dynamic-preview-proposed', className: 'soulheart-source-copy' },
                dynSummary(dv.plan, (dv.originalRevision ?? 0) + 1, true)),
              h('p', { key: 'dynamic-preview-source-c', className: 'soulheart-source-copy' },
                t(dv.plan.stateRule?.enabled ? 'routine.aheart.dynamic.sourceCOn' : 'routine.aheart.dynamic.sourceCOff')),
              h('p', { key: 'dynamic-preview-source-i', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.sourceI', { value: dv.plan.personaOffsetMinutes })),
              h('p', { key: 'dynamic-preview-source-r', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.sourceRoutine', { value: dv.plan.routineOffsetMinutes })),
              h('p', { key: 'dynamic-preview-source-missing', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.sourceMissing')),
              ex
                ? h('p', { key: 'dynamic-preview-example', className: 'soulheart-source-copy' },
                    t('routine.aheart.dynamic.previewAt', {
                      time: heartbeatTimeText(ex.dueAtUtcMs), delay: ex.delayMinutes,
                      base: ex.breakdown.baseMinutes, routine: ex.breakdown.routineOffsetMinutes,
                      state: ex.breakdown.stateOffsetMinutes, persona: ex.breakdown.personaOffsetMinutes,
                      random: ex.breakdown.randomOffsetMinutes,
                    }))
                : null,
              ex && ex.sleepDeferredMs > 0
                ? h('p', { key: 'dynamic-preview-deferred', className: 'soulheart-source-copy' },
                    t('routine.aheart.dynamic.previewDeferred', {
                      from: heartbeatTimeText(ex.sleepDeferral?.fromUtcMs), to: heartbeatTimeText(ex.sleepDeferral?.toUtcMs),
                    }))
                : null,
              h('div', { key: 'dynamic-preview-save-row', className: 'soulheart-actions' },
                h('button', {
                  type: 'button', className: 'soulheart-button', disabled: busyNow,
                  onClick: saveDynamicPreview,
                }, t('routine.aheart.dynamic.save'))),
            );
          }
          if (hb.mode === 'dynamic' && hb.phase === 'active') {
            hbLines.push(
              h('h4', { key: 'dynamic-oneshot-title', className: 'soulheart-source-title' },
                t('routine.aheart.dynamic.oneShotTitle')),
              h('p', { key: 'dynamic-oneshot-subtitle', className: 'soulheart-source-copy' },
                t('routine.aheart.dynamic.oneShotSubtitle')),
              h('div', { key: 'dynamic-oneshot-fields', className: 'soulheart-two-col' },
                h('div', null,
                  h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-aheart-oneshot-delta' },
                    t('routine.aheart.dynamic.oneShotDeltaLabel')),
                  h('input', {
                    id: 'soulheart-aheart-oneshot-delta', type: 'number', step: 1, min: -720, max: 720,
                    className: 'soulheart-input', value: oneShotDelta, disabled: busyNow,
                    onChange: (event) => { setOneShotDelta(event.target.value); setOneShotProposal(null); setActionError(''); },
                  })),
                h('div', null,
                  h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-aheart-oneshot-valid' },
                    t('routine.aheart.dynamic.oneShotExpiryLabel')),
                  h('input', {
                    id: 'soulheart-aheart-oneshot-valid', type: 'number', step: 1, min: 1, max: 10080,
                    className: 'soulheart-input', value: oneShotValidFor, disabled: busyNow,
                    onChange: (event) => { setOneShotValidFor(event.target.value); setOneShotProposal(null); setActionError(''); },
                  }))),
              h('div', { key: 'dynamic-oneshot-start', className: 'soulheart-actions' },
                h('button', {
                  type: 'button', className: 'soulheart-button', disabled: busyNow,
                  onClick: previewOneShot,
                }, t('routine.aheart.dynamic.oneShotPreview'))),
            );
            if (oneShotProposal) {
              hbLines.push(
                h('h4', { key: 'dynamic-oneshot-preview-title', className: 'soulheart-source-title' },
                  t('routine.aheart.dynamic.oneShotPreviewTitle')),
                h('p', { key: 'dynamic-oneshot-proposal', className: 'soulheart-source-copy' },
                  t('routine.aheart.dynamic.oneShotProposal', {
                    delta: signedMinutes(oneShotProposal.proposed?.deltaMinutes),
                    expires: heartbeatTimeText(oneShotProposal.proposed?.expiresAtUtcMs),
                  })),
                h('div', { key: 'dynamic-oneshot-actions', className: 'soulheart-actions' },
                  h('button', {
                    type: 'button', className: 'soulheart-button', disabled: busyNow,
                    onClick: acceptOneShot,
                  }, t('routine.aheart.dynamic.oneShotAccept')),
                  h('button', {
                    type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busyNow,
                    onClick: rejectOneShot,
                  }, t('routine.aheart.dynamic.oneShotReject'))),
              );
            }
          }
        }
        heartbeatCard = h('section', { className: 'soulheart-source-card', id: 'soulheart-a-heartbeat' }, ...hbLines);
      }

      let forecastCard = null;
      if (status === 'valid' && routine.forecast) {
        const forecast = routine.forecast;
        forecastCard = forecast.ok
          ? h('section', { className: 'soulheart-source-card' },
              h('h3', { className: 'soulheart-source-title' }, t('routine.forecastTitle')),
              h('p', { className: 'soulheart-source-copy' }, t('routine.forecastDate', { date: forecast.localDate })),
              h('p', { className: 'soulheart-source-copy' }, t('routine.now', { time: routineDisplayTime(forecast.localDateTime) })),
              h('p', { className: 'soulheart-source-copy' }, t('routine.previewAnchorLine', {
                interval: forecast.intervalMinutes, anchor: forecast.anchorLocalTime,
                reference: routineDisplayTime(forecast.referenceLocalDateTime),
              })),
              h('p', { className: 'soulheart-source-copy' }, phaseLabel(forecast)),
              forecast.nextBoundary
                ? h('p', { className: 'soulheart-source-copy' }, t('routine.nextBoundary', {
                    time: routineDisplayTime(forecast.nextBoundary.localDateTime),
                    target: t(forecast.nextBoundary.toPhase === 'awake' ? 'routine.targetAwake' : 'routine.targetSleep'),
                  }))
                : null,
              h('p', { className: 'soulheart-source-copy' }, t('routine.nextHeartbeat', { time: routineDisplayTime(forecast.nextHeartbeat?.atLocal) })),
              h('p', { className: 'soulheart-source-copy' }, t('routine.heartbeatReason', {
                reason: t(forecast.nextHeartbeat?.reason === 'next-cycle' ? 'routine.reason.next-cycle' : 'routine.reason.sleep-window-skip'),
                skipped: forecast.nextHeartbeat?.skippedCount ?? 0,
              })),
              h('p', { className: 'soulheart-source-copy' }, `${t('routine.overridesTitle')}: ${overridesText(forecast)}`),
              h('h4', { className: 'soulheart-source-title' }, t('routine.windowsTitle')),
              h('ul', { className: 'soulheart-list' }, ...forecast.windows.slice(0, 5).map((window, index) => h('li', { key: `${window.windowStartDate}-${index}` },
                t('routine.windowLine', { source: windowSource(window.source), start: routineDisplayTime(window.startLocal), end: routineDisplayTime(window.endLocal) })))))
          : h('section', { className: 'soulheart-source-card' },
              h('h3', { className: 'soulheart-source-title' }, t('routine.forecastTitle')),
              h('p', { className: 'soulheart-source-copy' }, routineErrorText(t, forecast)));
      }

      const legacy = routine.legacy;
      const legacyCard = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('routine.migrationTitle')),
        legacy?.available
          ? h('p', { className: 'soulheart-source-copy' }, t('routine.migrationAvailable', {
              sleep: legacy.sleepAt, wake: legacy.wakeAt, date: legacy.date || '—',
            }))
          : h('p', { className: 'soulheart-source-copy' }, t('routine.migrationUnavailable', { status: legacy?.status || 'unavailable' })),
        legacy?.available && status === 'missing'
          ? h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', onClick: previewMigration, disabled: busyNow }, t('routine.migrationPreview')))
          : legacy?.available && status === 'valid'
            ? h('p', { className: 'soulheart-source-copy' }, t('routine.migrationNeedsNoConfig'))
            : null);

      const newPreviewCard = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('routine.newPreviewTitle')),
        h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-routine-zone' }, t('routine.zoneLabel')),
        h('input', {
          id: 'soulheart-routine-zone', type: 'text', className: 'soulheart-input', value: zone,
          onChange: editValue(setZone), placeholder: 'Asia/Shanghai', disabled: busyNow,
        }),
        h('p', { className: 'soulheart-source-copy' }, t('routine.zoneHint')),
        h('h4', { className: 'soulheart-source-title' }, t('routine.nlTitle')),
        h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-routine-text' }, t('routine.nlLabel')),
        h('textarea', {
          id: 'soulheart-routine-text', className: 'soulheart-input soulheart-routine-textarea', rows: 3,
          value: requestText, onChange: editValue(setRequestText),
          placeholder: t('routine.nlPlaceholder'), disabled: busyNow,
        }),
        h('div', { className: 'soulheart-actions' },
          h('button', { type: 'button', className: 'soulheart-button', onClick: previewFromText, disabled: busyNow }, t('routine.previewNL')),
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => { setRequestText(exampleText); invalidatePreview(true); }, disabled: busyNow }, t('routine.fillExample'))),
        h('h4', { className: 'soulheart-source-title' }, t('routine.manualTitle')),
        h('div', { className: 'soulheart-two-col' },
          [['soulheart-routine-sleep', t('routine.sleepLabel'), sleepAt, setSleepAt],
            ['soulheart-routine-wake', t('routine.wakeLabel'), wakeAt, setWakeAt],
            ['soulheart-routine-interval', t('routine.intervalLabel'), intervalText, setIntervalText],
            ['soulheart-routine-anchor', t('routine.anchorLabel'), anchorLocalTime, setAnchorLocalTime]]
            .map(([id, label, value, setter]) => h('div', { key: id },
              h('label', { className: 'soulheart-field-label', htmlFor: id }, label),
              h('input', { id, type: 'text', className: 'soulheart-input', value, onChange: editValue(setter), disabled: busyNow })))),
        h('p', { className: 'soulheart-source-copy' }, t('routine.anchorNote')),
        h('div', { className: 'soulheart-actions' },
          h('button', { type: 'button', className: 'soulheart-button', onClick: previewFromFields, disabled: busyNow }, t('routine.previewManual'))));

      let previewCard = null;
      if (plan) {
        const preview = plan.preview;
        previewCard = h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, t('routine.previewTitle')),
          plan.requestText ? h('p', { className: 'soulheart-source-copy' }, `“${plan.requestText}”`) : null,
          h('p', { className: 'soulheart-source-copy' }, t('routine.previewSource', { source: sourceLabel(plan.source) })),
          preview?.ok
            ? h('div', null,
                h('p', { className: 'soulheart-source-copy' }, t('routine.previewTimezone', {
                  zone: preview.timeZone, offset: routineOffsetLabel(preview.offsetMinutes ?? 0),
                })),
                h('p', { className: 'soulheart-source-copy' }, t('routine.forecastDate', { date: preview.localDate })),
                h('p', { className: 'soulheart-source-copy' }, t('routine.now', { time: routineDisplayTime(preview.localDateTime) })),
                h('p', { className: 'soulheart-source-copy' }, t('routine.previewAnchorLine', {
                  interval: preview.intervalMinutes, anchor: preview.anchorLocalTime,
                  reference: routineDisplayTime(preview.referenceLocalDateTime),
                })),
                h('p', { className: 'soulheart-source-copy' }, t('routine.previewRegular', {
                  sleep: preview.profile.sleepAt, wake: preview.profile.wakeAt, cross: crossLabel(preview.profile.crossDay),
                })),
                h('p', { className: 'soulheart-source-copy' }, t('routine.previewOverrides', { list: overridesText(preview) })),
                h('p', { className: 'soulheart-source-copy' }, phaseLabel(preview)),
                preview.nextBoundary
                  ? h('p', { className: 'soulheart-source-copy' }, t('routine.previewNextBoundary', { time: routineDisplayTime(preview.nextBoundary.localDateTime) }))
                  : null,
                h('p', { className: 'soulheart-source-copy' }, t('routine.previewNextHeartbeat', { time: routineDisplayTime(preview.nextHeartbeat?.atLocal) })),
                h('p', { className: 'soulheart-source-copy' }, t('routine.previewSkipped', { n: preview.nextHeartbeat?.skippedCount ?? 0 })),
                h('ul', { className: 'soulheart-list' }, ...preview.windows.slice(0, 5).map((window, index) => h('li', { key: `${window.windowStartDate}-${index}` },
                  t('routine.windowLine', { source: windowSource(window.source), start: routineDisplayTime(window.startLocal), end: routineDisplayTime(window.endLocal) })))))
            : h('p', { className: 'soulheart-source-copy' }, routineErrorText(t, preview)),
          h('p', { className: 'soulheart-source-copy' }, t('routine.heartbeatOff')),
          heartbeat?.authorization && ['active', 'paused'].includes(heartbeat.authorization.status)
            ? h('p', { className: 'soulheart-source-copy' }, t('routine.aheart.previewImpact'))
            : null,
          plan.expired ? h('p', { className: 'soulheart-message soulheart-message-error' }, t('routine.errorExpired')) : null,
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', onClick: confirmSave, disabled: busyNow || plan.expired || !preview?.ok }, t('routine.confirmSave')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: cancelPreview, disabled: busyNow }, t('routine.cancelPreview'))));
      }

      const history = (routine.plans || []).filter((entry) => entry.status !== 'previewed').slice(0, 5);
      let historyCard = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('routine.historyTitle')),
        routine.historyWarning
          ? h('p', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, t('routine.historyWarning', { reason: routine.historyWarning }))
          : null,
        history.length === 0
          ? h('p', { className: 'soulheart-source-copy' }, t('routine.historyEmpty'))
          : h('div', null, ...history.map((entry) => {
              const after = entry.after || {};
              return h('div', { key: entry.planId, className: 'soulheart-backup-row' },
                h('div', null,
                  h('div', null, t('routine.planSummary', {
                    sleep: after.sleepAt, wake: after.wakeAt, zone: after.timeZone, n: after.overrides?.length ?? 0,
                  })),
                  h('div', { className: 'soulheart-source-meta' }, `${t(`routine.status.${entry.status}`)} · ${entry.createdAt}`)),
                entry.status === 'applied' && entry.undoAvailable === true
                  ? h('div', { className: 'soulheart-actions' },
                      h('button', {
                        type: 'button', className: 'soulheart-button',
                        onClick: () => { if (undoId === entry.planId) undoPlan(entry.planId); else setUndoId(entry.planId); },
                        disabled: busyNow,
                      }, t(undoId === entry.planId ? 'routine.confirmUndo' : 'routine.undo')),
                      undoId === entry.planId
                        ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => setUndoId(null), disabled: busyNow }, t('start.historyResetCancel'))
                        : null)
                  : null);
            })),
        h('p', { className: 'soulheart-source-copy' }, t('routine.undoNote')));
      if (heartbeat?.authorization && ['active', 'paused'].includes(heartbeat.authorization.status)) {
        historyCard = h('div', null, historyCard,
          h('p', { className: 'soulheart-source-copy' }, t('routine.aheart.previewImpact')));
      }

      return h('div', panelProps,
        sectionHead, ...lines,
        h('div', { className: 'soulheart-source-stack' }, currentCard, heartbeatCard, forecastCard, legacyCard, newPreviewCard, previewCard, historyCard));
    }

    function MoodPanel({ t, lang, call, legacyMood }) {
      function moodDefaultZone() {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
      }
      function moodLocalDate() {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      }
      function moodBlankForm() {
        return { occurred_date: moodLocalDate(), occurred_time: '', time_zone: moodDefaultZone(), text: '', reason: '' };
      }
      function moodFieldsOf(settings) {
        return {
          valence: String(settings.baseline.valence), energy: String(settings.baseline.energy), tension: String(settings.baseline.tension),
          impactScale: String(settings.impactScale), halfLifeMinutes: String(settings.halfLifeMinutes),
        };
      }
      const [overview, setOverview] = React.useState(null);
      const [workspaceId, setWorkspaceId] = React.useState('');
      const [view, setView] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [message, setMessage] = React.useState('');
      const [preview, setPreview] = React.useState(null);
      const [editingId, setEditingId] = React.useState('');
      const [form, setForm] = React.useState(moodBlankForm);
      const [agentFields, setAgentFields] = React.useState({ valence: '50', energy: '50', tension: '50', impactScale: '1', halfLifeMinutes: '720' });

      function failText(result) { return t('mood.failed', { code: result?.code ?? 'error' }); }
      async function loadOverview() {
        setLoading(true); setError(''); setMessage('');
        try {
          const result = await call('mood.overview');
          if (result?.ok !== true) { setOverview(null); setView(null); setError(failText(result)); return; }
          setOverview(result);
          setWorkspaceId(result.defaultWorkspaceId || '');
          setView(result.view || null);
          setPreview(null);
        } catch (err) { setError(err?.message ?? String(err)); }
        finally { setLoading(false); }
      }
      React.useEffect(() => { loadOverview(); }, []);
      const settingsKey = view?.agent ? JSON.stringify(view.agent.settings) : '';
      React.useEffect(() => {
        if (view?.agent?.settings) setAgentFields(moodFieldsOf(view.agent.settings));
      }, [settingsKey]);

      async function switchWorkspace(nextId) {
        setWorkspaceId(nextId); setPreview(null); setError(''); setMessage('');
        if (!nextId) { setView(null); return; }
        setBusy(true);
        try {
          const result = await call('mood.view', { workspaceId: nextId });
          if (result?.ok !== true) setError(failText(result));
          else { setView(result); setEditingId(''); setForm(moodBlankForm()); }
        } catch (err) { setError(err?.message ?? String(err)); }
        finally { setBusy(false); }
      }
      async function review(action, input) {
        if (!workspaceId) return;
        setBusy(true); setError(''); setMessage('');
        try {
          const result = await call('mood.preview', { workspaceId, action, input });
          if (result?.ok !== true) { setError(failText(result)); return; }
          setPreview(result);
        } catch (err) { setError(err?.message ?? String(err)); }
        finally { setBusy(false); }
      }
      async function confirmPreview() {
        if (!preview || !workspaceId) return;
        setBusy(true); setError(''); setMessage('');
        try {
          const method = preview.plan.requiresHardDelete ? 'mood.purgeApply' : 'mood.apply';
          const result = await call(method, {
            workspaceId, planId: preview.planId, confirmationToken: preview.confirmationToken,
          });
          if (result?.ok !== true) { setError(failText(result)); return; }
          setView(result.view); setPreview(null); setMessage(t('mood.applied'));
          if (!preview.plan.action.startsWith('agent')) { setEditingId(''); setForm(moodBlankForm()); }
        } catch (err) { setError(err?.message ?? String(err)); }
        finally { setBusy(false); }
      }
      async function cancelPreview() {
        if (!preview || !workspaceId) return;
        setBusy(true); setError('');
        try {
          const result = await call('mood.cancel', { workspaceId, planId: preview.planId });
          if (result?.ok !== true) setError(failText(result));
          else { setPreview(null); setMessage(''); }
        } catch (err) { setError(err?.message ?? String(err)); }
        finally { setBusy(false); }
      }
      function startEditing(record) {
        setEditingId(record.id);
        setForm({
          occurred_date: record.occurred_date, occurred_time: record.occurred_time || '',
          time_zone: record.time_zone, text: record.text, reason: record.reason || '',
        });
        setPreview(null); setError(''); setMessage('');
      }
      function submitForm() {
        const input = {
          occurred_date: form.occurred_date, occurred_time: form.occurred_time.trim() || null,
          time_zone: form.time_zone, text: form.text, reason: form.reason.trim() || null,
        };
        if (editingId) {
          const record = view?.user?.records?.find((item) => item.id === editingId);
          input.recordId = editingId;
          if (record) input.targetRevision = record.revision;
          review('user-correct', input);
        } else review('user-add', input);
      }
      function editField(key) { return (event) => setForm({ ...form, [key]: event.target.value }); }
      function editAgentField(key) { return (event) => setAgentFields({ ...agentFields, [key]: event.target.value }); }
      function dimText(state) {
        return `${t('mood.valence')} ${state.valence} · ${t('mood.energy')} ${state.energy} · ${t('mood.tension')} ${state.tension}`;
      }
      function agentSettingsInput() {
        return {
          baseline: { valence: Number(agentFields.valence), energy: Number(agentFields.energy), tension: Number(agentFields.tension) },
          impactScale: Number(agentFields.impactScale), halfLifeMinutes: Number(agentFields.halfLifeMinutes),
        };
      }

      const disabled = busy || loading;
      const lines = [];
      if (error) lines.push(h('div', { key: 'error', className: 'soulheart-message soulheart-message-error', role: 'alert' }, error));
      if (message) lines.push(h('div', { key: 'message', className: 'soulheart-message soulheart-message-ok', role: 'status' }, message));
      const panelProps = { className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-mood', 'aria-labelledby': 'soulheart-tab-button-mood' };
      if (loading) return h('div', panelProps, h('h2', { className: 'soulheart-section-title' }, t('mood.title')), h('p', { className: 'soulheart-section-sub' }, t('mood.loading')));
      if (!overview) return h('div', panelProps, h('h2', { className: 'soulheart-section-title' }, t('mood.title')), ...lines, h('div', { className: 'soulheart-source-card' }, t('mood.noWorkspace')));

      const workspaceOptions = overview.workspaces.map((item) => h('option', { key: item.id, value: item.id }, item.title || item.root || item.id));
      const workspaceBar = h('section', { className: 'soulheart-source-card' },
        h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-mood-workspace' }, t('mood.workspace')),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          h('select', {
            id: 'soulheart-mood-workspace', className: 'soulheart-input', style: { flex: '1 1 260px' },
            value: workspaceId, disabled: disabled, onChange: (event) => switchWorkspace(event.target.value),
          },
            h('option', { value: '' }, lang === 'zh' ? '请选择工作区' : 'Choose a workspace'),
            ...workspaceOptions),
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: loadOverview, disabled: disabled }, t('mood.refresh'))),
        h('p', { className: 'soulheart-source-copy' }, t('mood.workspaceHint')));

      const legacyCard = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('mood.legacyTitle')),
        h('p', { className: 'soulheart-source-copy' }, legacyMood ? legacyMood : t('mood.legacyNone')),
        h('p', { className: 'soulheart-source-footnote' }, t('mood.legacyBody')));

      const previewCard = preview ? h('section', { className: 'soulheart-source-card', 'aria-live': 'polite' },
        h('h3', { className: 'soulheart-source-title' }, t('mood.previewTitle')),
        h('p', { className: 'soulheart-source-copy' }, preview.plan.summary),
        preview.plan.requiresHardDelete ? h('p', { className: 'soulheart-source-copy', role: 'alert' }, t('mood.hardDeleteWarning')) : null,
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' } },
          h('button', { type: 'button', className: 'soulheart-button', onClick: confirmPreview, disabled: disabled },
            preview.plan.requiresHardDelete ? t('mood.confirmPurge') : t('mood.confirmApply')),
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: cancelPreview, disabled: disabled }, t('mood.cancelPreview')))) : null;

      if (!view) return h('div', panelProps,
        h('h2', { className: 'soulheart-section-title' }, t('mood.title')),
        h('p', { className: 'soulheart-section-sub' }, t('mood.subtitle')), ...lines, workspaceBar, legacyCard);

      const records = view.user?.records || [];
      const userTitle = h('h3', { className: 'soulheart-source-title' }, t('mood.userTitle'));
      const field = (id, label, kind, value, setter, placeholder = '') => h('div', { key: id },
        h('label', { className: 'soulheart-field-label', htmlFor: id }, label),
        kind === 'textarea'
          ? h('textarea', { id, className: 'soulheart-input', rows: 2, value, onChange: setter, disabled, placeholder })
          : h('input', { id, className: 'soulheart-input', type: 'text', value, onChange: setter, disabled, placeholder }));

      const selfForm = h('section', { className: 'soulheart-source-card' },
        userTitle, h('p', { className: 'soulheart-source-copy' }, t('mood.userSubtitle')),
        h('div', { className: 'soulheart-form', style: { display: 'grid', gap: '4px' } },
          field('soulheart-mood-date', t('mood.occurredDate'), 'input', form.occurred_date, editField('occurred_date')),
          field('soulheart-mood-time', t('mood.occurredTime'), 'input', form.occurred_time, editField('occurred_time')),
          field('soulheart-mood-zone', t('mood.timeZone'), 'input', form.time_zone, editField('time_zone')),
          field('soulheart-mood-text', t('mood.text'), 'textarea', form.text, editField('text')),
          field('soulheart-mood-reason', t('mood.reason'), 'input', form.reason, editField('reason'))),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' } },
          h('button', { type: 'button', className: 'soulheart-button', onClick: submitForm, disabled },
            editingId ? t('mood.saveCorrect') : t('mood.previewAdd')),
          editingId ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => { setEditingId(''); setForm(moodBlankForm()); setPreview(null); }, disabled }, t('mood.cancelEdit')) : null));

      const recordCards = records.length === 0
        ? h('p', { className: 'soulheart-source-copy' }, t('mood.userEmpty'))
        : h('ul', { className: 'soulheart-list', style: { listStyle: 'none', padding: 0, margin: '10px 0 0' } }, ...records.map((record) => {
          const actionButton = (key, label, action, input, quiet = false) => h('button', {
            key, type: 'button', className: quiet ? 'soulheart-button soulheart-button-quiet' : 'soulheart-button',
            disabled, onClick: () => review(action, input || { recordId: record.id }),
          }, label);
          return h('li', { key: record.id, className: 'soulheart-card', style: { minHeight: 0, marginTop: '10px' } },
            h('div', { style: { fontWeight: 650, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, record.text),
            h('p', { className: 'soulheart-card-help' },
              `${record.occurred_date}${record.occurred_time ? ' ' + record.occurred_time : ''} · ${record.time_zone} · ${t('mood.rev', { n: record.revision })} · ${t('mood.recordedAt', { time: formatDateTime(record.recorded_at, lang) })}`),
            h('p', { className: 'soulheart-card-help' }, t('mood.channel', { kind: record.source?.kind || '—', channel: record.source?.channel || '—' })),
            record.reason ? h('p', { className: 'soulheart-card-help' }, `${t('mood.reason')}: ${record.reason}`) : null,
            record.status === 'deleted' ? h('p', { className: 'soulheart-card-help' }, t('mood.recordDeleted')) : null,
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' } },
              record.status === 'active' ? h('button', { type: 'button', className: 'soulheart-button', onClick: () => startEditing(record), disabled }, t('mood.previewCorrect')) : null,
              record.revision > 1 ? actionButton('undo', t('mood.undo'), 'user-undo', null, true) : null,
              record.status === 'active' ? actionButton('delete', t('mood.delete'), 'user-delete', null, true) : null,
              actionButton('purge', t('mood.purge'), 'user-purge', null, true)));
        }));

      const userReadable = view.user?.status === 'ok' || view.user?.status === 'missing';
      const userSection = userReadable ? [selfForm, recordCards] : [
        h('div', { key: 'user-unreadable', className: 'soulheart-message soulheart-message-error', role: 'alert' },
          t('mood.userUnreadable', { status: view.user?.status || 'unknown' })),
        h('p', { key: 'user-unreadable-hint', className: 'soulheart-source-copy' }, t('mood.userUnreadableHint')),
      ];

      const agent = view.agent;
      const agentKnown = agent?.status === 'ok' || agent?.status === 'missing';
      const agentDerived = agent?.derived || { state: { valence: 50, energy: 50, tension: 50 }, baseline: { valence: 50, energy: 50, tension: 50 }, contributions: [] };
      const agentSettingField = (key, label) => field(`soulheart-agent-${key}`, label, 'input', agentFields[key], editAgentField(key));
      const agentDetails = agentKnown
        ? [
          h('p', { key: 'agent-state', className: 'soulheart-source-copy' }, `${t('mood.agentSim')} ${agent?.enabled ? t('mood.agentOn') : t('mood.agentOff')} · ${t('mood.evaluatedAt', { time: formatDateTime(agentDerived.evaluatedAt, lang) })}`),
          h('p', { key: 'agent-derived', className: 'soulheart-source-copy' }, `${t('mood.current')}: ${dimText(agentDerived.state)} · ${t('mood.baseline')}: ${dimText(agentDerived.baseline)}`),
          h('div', { key: 'agent-controls', style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' } },
            !agent?.enabled ? h('button', { type: 'button', className: 'soulheart-button', onClick: () => review('agent-enable', {}), disabled }, t('mood.agentEnable')) : null,
            agent?.enabled ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => review('agent-disable', {}), disabled }, t('mood.agentDisable')) : null,
            agent?.exists ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => review('agent-reset', {}), disabled }, t('mood.agentReset')) : null),
          h('h4', { key: 'agent-contrib-head', className: 'soulheart-source-title' }, t('mood.contributions')),
          agentDerived.contributions?.length
            ? h('ul', { key: 'agent-contribs', className: 'soulheart-list' }, ...agentDerived.contributions.slice(0, 5).map((item) => h('li', { key: item.eventId },
                `${item.summary} · ${item.appraisal} · ${Math.round(item.ageMinutes)} min · ×${item.factor}`)))
            : h('p', { key: 'agent-no-contrib', className: 'soulheart-source-copy' }, t('mood.noContrib')),
          h('details', { key: 'agent-settings', style: { marginTop: '10px' } },
            h('summary', { className: 'soulheart-field-label' }, t('mood.settingsTitle')),
            h('div', { style: { display: 'grid', gap: '4px' } },
              agentSettingField('valence', t('mood.valence')), agentSettingField('energy', t('mood.energy')), agentSettingField('tension', t('mood.tension')),
              agentSettingField('impactScale', t('mood.impactScale')), agentSettingField('halfLifeMinutes', t('mood.halfLife'))),
            h('button', { type: 'button', className: 'soulheart-button', onClick: () => review('agent-settings', agentSettingsInput()), disabled }, t('mood.previewSettings'))),
          h('p', { key: 'agent-note', className: 'soulheart-source-footnote' }, t('mood.agentEventNote')),
          h('h4', { key: 'agent-events-head', className: 'soulheart-source-title' }, t('mood.events')),
          agent?.events?.length
            ? h('ul', { key: 'agent-events', className: 'soulheart-list' }, ...agent.events.slice(0, 20).map((ev) => h('li', { key: ev.id },
                h('div', null, `${ev.summary} · ${ev.appraisal}`),
                h('div', { className: 'soulheart-card-help' }, t('mood.eventMeta', { id: ev.id, status: ev.status, rev: ev.revision })),
                h('button', {
                  type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled,
                  onClick: () => review(ev.status === 'active' ? 'agent-event-void' : 'agent-event-restore', { eventId: ev.id, targetRevision: ev.revision }),
                }, ev.status === 'active' ? t('mood.eventVoid') : t('mood.eventRestore')))))
            : h('p', { key: 'agent-no-events', className: 'soulheart-source-copy' }, t('mood.noEvents')),
        ]
        : [
          h('div', { key: 'agent-unreadable', className: 'soulheart-message soulheart-message-error', role: 'alert' }, t('mood.agentUnreadable', { status: agent?.status || 'unknown' })),
          h('p', { key: 'agent-unknown', className: 'soulheart-source-copy' }, t('mood.agentEnableUnknown')),
        ];
      const agentSection = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('mood.agentTitle')),
        h('p', { className: 'soulheart-source-copy' }, t('mood.agentSubtitle')),
        ...agentDetails);

      return h('div', panelProps,
        h('h2', { className: 'soulheart-section-title' }, t('mood.title')),
        h('p', { className: 'soulheart-section-sub' }, t('mood.subtitle')),
        ...lines, workspaceBar, previewCard, legacyCard, ...userSection, agentSection);
    }

    function StartPanel({ t, lang, data, loading, error, onRefresh, call, onSnapshot, onGo }) {
      const readiness = data?.readiness;
      const [preview, setPreview] = React.useState(false);
      const [busy, setBusy] = React.useState(false);
      const [message, setMessage] = React.useState('');
      const [actionError, setActionError] = React.useState('');
      const props = { role: 'tabpanel', id: 'soulheart-tab-start', 'aria-labelledby': 'soulheart-tab-button-start' };
      if (loading) return h('div', props, h('p', { className: 'soulheart-section-sub' }, t('start.loading')));
      if (error) {
        return h('div', props,
          h('p', { className: 'soulheart-section-sub' }, t('start.noReadiness')),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', onClick: onRefresh }, t('refresh'))));
      }
      if (!readiness) {
        return h('div', props,
          h('p', { className: 'soulheart-section-sub' }, t('start.noReadiness')),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', onClick: onRefresh }, t('refresh'))));
      }

      const source = readiness.data.source;
      const dsh = readiness.runtime.dsh;
      let dshValue = t('start.dshNotDetected');
      if (dsh?.detected) {
        const requirementText = dsh.requirements && Object.keys(dsh.requirements).length
          ? `（${Object.entries(dsh.requirements).map(([key, value]) => `${key} ${value}`).join('，')}）` : '';
        dshValue = `${dsh.detected} · ${dsh.status === 'matches' ? t('start.dshMatches')
          : dsh.status === 'mismatch' ? t('start.dshMismatch')
          : dsh.status === 'invalid-manifest' ? t('start.dshInvalidManifest') : t('start.dshUnverified')}${requirementText}`;
      } else if (readiness.modes.plugin.available) {
        dshValue = t('start.dshUnverified');
      }
      const modeValue = [
        `${t('start.mode.plugin')}: ${readiness.modes.plugin.available ? t('start.modeAvailable') : t('start.modeUnavailable')}`,
        `${t('start.mode.document')}: ${readiness.modes.document.available ? t('start.modeAvailable') : t('start.modeUnavailable')}`,
      ].join(' · ');
      const checks = [
        { key: 'node', label: t('start.nodeLabel'), value: `${readiness.runtime.node.version || t('start.notDetected')} · ${readiness.runtime.node.supported ? t('start.supported') : t('start.unsupported')}` },
        { key: 'platform', label: t('start.platformLabel'), value: `${readiness.runtime.platform.name || 'unknown'} ${readiness.runtime.platform.arch || ''} · ${readiness.runtime.platform.tested ? t('start.tested') : t('start.untested')}` },
        { key: 'dsh', label: t('start.dshLabel'), value: dshValue },
        { key: 'npm', label: t('start.npmLabel'), value: readiness.runtime.npm.version || t('start.npmOptional') },
        { key: 'data', label: t('start.dataLabel'), value: `${readStatusLabel(t, readiness.data.status)}${source?.displayPath ? ` · ${source.displayPath}` : ''}` },
        { key: 'modes', label: t('start.modesLabel'), value: modeValue },
      ];
      const agentExamples = readiness.overall === 'ready'
        ? [t('start.agentReadyExample1'), t('start.agentReadyExample2'), t('start.agentReadyExample3')]
        : [t('start.agentNeedsSetupExample')];
      const agentHint = readiness.overall === 'ready' ? t('start.agentReadyHint') : t('start.agentNeedsSetupHint');

      function errorText(value) {
        const key = `error.${value?.code || 'generic'}`;
        if (DICTIONARY[lang] && Object.prototype.hasOwnProperty.call(DICTIONARY[lang], key)) return t(key);
        return t('source.actionFailed', { reason: value?.code || t('error.generic') });
      }

      async function createSafeDefault() {
        if (busy) return;
        setBusy(true); setActionError(''); setMessage('');
        try {
          const value = await call('state.initialize', { path: readiness.initialize.suggestedPath, confirm: true });
          if (!value?.ok) { setActionError(errorText(value)); return; }
          setPreview(false);
          setMessage(t('start.initialized'));
          onSnapshot(value.snapshot);
          if (onGo) onGo('start');
        } catch (err) {
          setActionError(t('source.actionFailed', { reason: err instanceof Error ? err.message : String(err) }));
        } finally {
          setBusy(false);
        }
      }

      const nextLabel = `start.next.${readiness.nextStep.kind}`;
      let actions = null;
      if (readiness.nextStep.kind === 'view-overview') {
        actions = h('div', { className: 'soulheart-actions' },
          h('button', { type: 'button', className: 'soulheart-button', onClick: () => onGo('overview') }, t('start.openOverview')));
      } else if (readiness.nextStep.kind === 'initialize-safe-default' && readiness.initialize.available) {
        actions = preview ? null : h('div', { className: 'soulheart-actions' },
          h('button', { type: 'button', className: 'soulheart-button', onClick: () => setPreview(true), disabled: busy }, t('start.prepareInitialize')));
      } else if (['choose-data-source', 'review-data-source', 'review-settings'].includes(readiness.nextStep.kind)) {
        actions = h('div', { className: 'soulheart-actions' },
          h('button', { type: 'button', className: 'soulheart-button', onClick: () => onGo('source') }, t('start.openSource')));
      }

      const previewCard = preview ? h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('start.initializePreview')),
        h('p', { className: 'soulheart-source-copy' }, t('start.initializePath')),
        h('p', { className: 'soulheart-source-current-path' }, readiness.initialize.suggestedPath),
        h('p', { className: 'soulheart-source-copy' }, t('start.initializeExplain')),
        h('div', { className: 'soulheart-actions' },
          h('button', { type: 'button', className: 'soulheart-button', onClick: createSafeDefault, disabled: busy }, t('start.confirmInitialize')),
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', onClick: () => setPreview(false), disabled: busy }, t('start.cancel')))) : null;

      return h('div', props,
        h('div', { className: 'soulheart-guide-banner' },
          h('p', { className: 'soulheart-guide-banner-copy' }, lang === 'zh'
            ? '第一次使用、保护已经养了很久的鱼、许愿与反悔，或者准备退出，都可以从同一个引导入口按需进入。'
            : 'First use, protecting an established companion, wishes and undo, or preparing to exit are all available from one guide entry.'),
          h('button', {
            type: 'button', id: 'soulheart-guide-open-from-start', className: 'soulheart-button',
            onClick: () => { if (onGo) onGo('guide'); },
          }, lang === 'zh' ? '打开使用引导' : 'Open Guide')),
        h('div', { className: 'soulheart-section-head' },
          h('h2', { className: 'soulheart-section-title' }, t('start.title')),
          h('p', { className: 'soulheart-section-sub' }, t('start.subtitle'))),
        message ? h('div', { className: 'soulheart-notice', role: 'status' }, t('start.initialized')) : null,
        actionError ? h('div', { className: 'soulheart-migration-note', role: 'alert' }, actionError) : null,
        h('div', { className: 'soulheart-source-stack' },
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, `${t('start.overallLabel')}: ${t(`start.overall.${readiness.overall}`)}`),
            h('p', { className: 'soulheart-source-copy' }, t(nextLabel)),
            actions, previewCard),
          readiness.warnings.includes('platform-untested')
            ? h('div', { className: 'soulheart-module-note' }, t('start.warning.platform')) : null,
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, t('start.environmentTitle')),
            h('ul', { className: 'soulheart-list' }, ...checks.slice(0, 4).map((row) => h('li', { key: row.key }, `${row.label}: ${row.value}`)))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, t('start.dataTitle')),
            h('ul', { className: 'soulheart-list' }, ...checks.slice(4).map((row) => h('li', { key: row.key }, `${row.label}: ${row.value}`)))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, t('start.documentModeTitle')),
            h('p', { className: 'soulheart-source-copy' }, t('start.documentModeHint')),
            h('p', { className: 'soulheart-source-footnote' },
              h('a', { href: 'https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/document-mode.md', target: '_blank', rel: 'noreferrer' }, t('start.documentModePromptLink')),
              ' · ',
              h('a', { href: 'https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/dual-modes.md', target: '_blank', rel: 'noreferrer' }, t('start.documentModeAcceptanceLink')))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, t('start.agentTitle')),
            h('p', { className: 'soulheart-source-copy' }, agentHint),
            h('ul', { className: 'soulheart-list' }, ...agentExamples.map((example, index) => h('li', { key: index }, `“${example}”`))),
            h('p', { className: 'soulheart-source-copy' }, t('start.agentSafety')),
            h('p', { className: 'soulheart-source-footnote' }, t('start.agentScope'))),
      h(ChangeHistory, { t, changes: data.changes, historyWarning: data.historyWarning, historyWarnings: data.historyWarnings, call, onSnapshot })));
    }

    function PersonaPanel({ t, lang, call }) {
      const [view, setView] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [message, setMessage] = React.useState('');
      const [preview, setPreview] = React.useState(null);
      const [wishText, setWishText] = React.useState('');
      const [wish, setWish] = React.useState(null);
      const [exportText, setExportText] = React.useState('');
      const [exportVisible, setExportVisible] = React.useState(false);
      const [importText, setImportText] = React.useState('');
      const [sourceDraft, setSourceDraft] = React.useState({ label: '', key: '', scope: 'global', priority: '100', text: '' });
      const [preferenceText, setPreferenceText] = React.useState('');
      const [preferenceScope, setPreferenceScope] = React.useState('global');

      async function load() {
        setLoading(true); setError('');
        try {
          const value = await call('persona.view', {});
          if (value?.ok !== true) { setView(null); setError(t('persona.actionError', { code: value?.code || 'unknown' })); return; }
          setView(value);
        } catch (err) { setError(t('persona.actionError', { code: err instanceof Error ? err.message : String(err) })); }
        finally { setLoading(false); }
      }
      React.useEffect(() => { load(); }, []);

      async function review(action, input) {
        if (busy) return;
        setBusy(true); setError(''); setMessage('');
        try {
          const value = await call('persona.preview', { action, input });
          if (value?.ok !== true) setError(t('persona.actionError', { code: value?.code || 'unknown' }));
          else setPreview(value);
        } catch (err) { setError(t('persona.actionError', { code: err instanceof Error ? err.message : String(err) })); }
        finally { setBusy(false); }
      }

      async function confirmPreview() {
        if (!preview || busy) return;
        setBusy(true); setError(''); setMessage('');
        try {
          const value = await call('persona.apply', { planId: preview.planId, confirmationToken: preview.confirmationToken });
          if (value?.ok !== true) { setError(t('persona.actionError', { code: value?.code || 'unknown' })); return; }
          setView(value.view); setPreview(null); setMessage(t('persona.applied')); setWish(null);
          if (value.view?.history && preview.action === 'source-add') setSourceDraft({ label: '', key: '', scope: 'global', priority: '100', text: '' });
          if (preview.action === 'preference-add') setPreferenceText('');
        } catch (err) { setError(t('persona.actionError', { code: err instanceof Error ? err.message : String(err) })); }
        finally { setBusy(false); }
      }

      async function cancelPreview() {
        if (!preview || busy) return;
        setBusy(true); setError('');
        try {
          const value = await call('persona.cancel', { planId: preview.planId });
          if (value?.ok !== true) setError(t('persona.actionError', { code: value?.code || 'unknown' }));
          else { setPreview(null); setMessage(''); }
        } catch (err) { setError(t('persona.actionError', { code: err instanceof Error ? err.message : String(err) })); }
        finally { setBusy(false); }
      }

      async function analyzeWish() {
        if (busy || !wishText.trim()) return;
        setBusy(true); setError(''); setMessage(''); setWish(null);
        try {
          const value = await call('persona.wish', { text: wishText });
          if (value?.ok !== true) setError(t('persona.actionError', { code: value?.code || 'unknown' }));
          else setWish(value);
        } catch (err) { setError(t('persona.actionError', { code: err instanceof Error ? err.message : String(err) })); }
        finally { setBusy(false); }
      }

      async function showExport() {
        if (busy) return;
        setBusy(true); setError('');
        try {
          const value = await call('persona.export', {});
          if (value?.ok !== true) setError(t('persona.actionError', { code: value?.code || 'unknown' }));
          else { setExportText(JSON.stringify(value.document, null, 2)); setExportVisible(true); }
        } catch (err) { setError(t('persona.actionError', { code: err instanceof Error ? err.message : String(err) })); }
        finally { setBusy(false); }
      }

      const disabled = busy || loading;
      const field = (id, label, kind, value, setter, placeholder = '') => h('div', { key: id },
        h('label', { className: 'soulheart-field-label', htmlFor: id }, label),
        kind === 'textarea'
          ? h('textarea', { id, className: 'soulheart-input', rows: 3, value, onChange: setter, disabled, placeholder })
          : h('input', { id, className: 'soulheart-input', type: 'text', value, onChange: setter, disabled, placeholder }));
      const panelProps = { role: 'tabpanel', className: 'soulheart-section', id: 'soulheart-tab-persona', 'aria-labelledby': 'soulheart-tab-button-persona' };
      const head = h('div', { className: 'soulheart-section-head' },
        h('h2', { className: 'soulheart-section-title' }, t('persona.title')),
        h('p', { className: 'soulheart-section-sub' }, t('persona.subtitle')));
      if (loading) return h('div', panelProps, head, h('p', { className: 'soulheart-section-sub' }, t('persona.loading')));
      if (!view) {
        return h('div', panelProps, head,
          error ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, error) : null,
          h('button', { type: 'button', className: 'soulheart-button', onClick: load, disabled }, t('refresh')));
      }

      const hasContent = Boolean(view.effectivePrompt);
      const host = view.host || {};
      const lines = [];
      if (message) lines.push(h('div', { key: 'message', className: 'soulheart-message soulheart-message-ok', role: 'status' }, message));
      if (error) lines.push(h('div', { key: 'error', className: 'soulheart-message soulheart-message-error', role: 'alert' }, error));

      const hostSection = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('persona.hostTitle')),
        h('p', { className: 'soulheart-pill', style: { display: 'inline-block', marginRight: '6px' } }, hasContent ? t('persona.savedYes') : t('persona.savedNo')),
        h('p', { className: 'soulheart-pill', style: { display: 'inline-block', marginRight: '6px' } }, host.attached ? t('persona.attachedYes') : t('persona.attachedNo')),
        h('p', { className: 'soulheart-pill', style: { display: 'inline-block' } }, host.verified ? t('persona.verifiedYes') : t('persona.verifiedNo')),
        h('p', { className: 'soulheart-source-footnote' }, t('persona.hostNote')),
        host.reason ? h('p', { className: 'soulheart-card-help' }, String(host.reason)) : null);

      const sourceForm = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('persona.sourceTitle')),
        h('p', { className: 'soulheart-source-copy' }, t('persona.sourceHint')),
        h('div', { style: { display: 'grid', gap: '4px' } },
          field('soulheart-persona-label', t('persona.label'), 'input', sourceDraft.label, (event) => setSourceDraft({ ...sourceDraft, label: event.target.value })),
          field('soulheart-persona-key', t('persona.key'), 'input', sourceDraft.key, (event) => setSourceDraft({ ...sourceDraft, key: event.target.value }), t('persona.keyHint')),
          field('soulheart-persona-priority', t('persona.priority'), 'input', sourceDraft.priority, (event) => setSourceDraft({ ...sourceDraft, priority: event.target.value })),
          h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-persona-scope' }, t('persona.scope')),
            h('select', { id: 'soulheart-persona-scope', className: 'soulheart-input', value: sourceDraft.scope, disabled, onChange: (event) => setSourceDraft({ ...sourceDraft, scope: event.target.value }) },
              h('option', { value: 'global' }, t('persona.scope.global')), h('option', { value: 'work' }, t('persona.scope.work')))),
          field('soulheart-persona-text', t('persona.sourceText'), 'textarea', sourceDraft.text, (event) => setSourceDraft({ ...sourceDraft, text: event.target.value }))),
        h('button', {
          type: 'button', className: 'soulheart-button', disabled,
          onClick: () => {
            if (!sourceDraft.label.trim() || !sourceDraft.text.trim()) { setError(t('persona.formError')); return; }
            review('source-add', { ...sourceDraft, priority: Number(sourceDraft.priority) });
          },
        }, t('persona.addSource')));

      const sources = view.sources.map((source) => (
        h('li', { key: source.id, className: 'soulheart-source-card', style: { marginTop: '10px' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } },
            h('strong', null, source.label),
            h('span', { className: 'soulheart-pill' }, `${t(`persona.scope.${source.scope}`)} · ${source.priority}${source.locked ? ' · ' + t('persona.locked') : ''}`)),
          h('p', { className: 'soulheart-card-help' }, `#${source.key}${source.fileName ? ' · ' + source.fileName : ''}`),
          h('p', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '8px 0' } }, source.text),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled, onClick: () => review('source-lock', { sourceId: source.id, locked: !source.locked }) }, t(source.locked ? 'persona.unlockSource' : 'persona.lockSource')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled, onClick: () => review('source-priority', { sourceId: source.id, priority: Math.min(1000, source.priority + 10) }) }, t('persona.raisePriority')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled, onClick: () => review('source-priority', { sourceId: source.id, priority: Math.max(0, source.priority - 10) }) }, t('persona.lowerPriority')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled, onClick: () => review('source-remove', { sourceId: source.id }) }, t('persona.removeSource')))
        )
      ));

      const preferencesSection = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('persona.preferenceTitle')),
        h('p', { className: 'soulheart-source-copy' }, t('persona.preferenceHint')),
        view.preferences.length === 0
          ? h('p', { className: 'soulheart-source-copy' }, t('persona.preferenceEmpty'))
          : h('ul', { className: 'soulheart-list' }, ...view.preferences.map((pref) => h('li', { key: pref.id },
            `${pref.text} · ${t(`persona.scope.${pref.scope}`)} `,
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled, onClick: () => review('preference-remove', { preferenceId: pref.id }) }, t('persona.removePreference'))))),
        h('div', { style: { display: 'grid', gap: '4px', marginTop: '8px' } },
          field('soulheart-persona-preference', t('persona.preferenceText'), 'input', preferenceText, (event) => setPreferenceText(event.target.value)),
          h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-persona-preference-scope' }, t('persona.scope')),
            h('select', { id: 'soulheart-persona-preference-scope', className: 'soulheart-input', value: preferenceScope, disabled, onChange: (event) => setPreferenceScope(event.target.value) },
              h('option', { value: 'global' }, t('persona.scope.global')), h('option', { value: 'work' }, t('persona.scope.work'))))),
        h('button', { type: 'button', className: 'soulheart-button', disabled, onClick: () => { if (preferenceText.trim()) review('preference-add', { text: preferenceText, scope: preferenceScope }); } }, t('persona.addPreference')));

      const wishBtns = [];
      if (wish?.kind === 'long_term') wishBtns.push(h('button', { key: 'pref', type: 'button', className: 'soulheart-button', disabled, onClick: () => review('preference-add', { text: wishText, scope: wish.scope === 'work' ? 'work' : 'global' }) }, t('persona.previewForPreference')));
      wishBtns.push(h('button', { key: 'close', type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled, onClick: () => setWish(null) }, t('persona.cancel')));
      const wishSection = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('persona.wishTitle')),
        h('p', { className: 'soulheart-source-copy' }, t('persona.wishHint')),
        field('soulheart-persona-wish', t('persona.wishTitle'), 'textarea', wishText, (event) => { setWishText(event.target.value); setWish(null); }, t('persona.wishPlaceholder')),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' } },
          h('button', { type: 'button', className: 'soulheart-button', disabled, onClick: analyzeWish }, t('persona.wishAnalyze'))),
        wish ? h('div', { style: { marginTop: '8px' } },
          h('p', { className: 'soulheart-source-copy' }, t(`persona.kind.${wish.kind}`)),
          h('p', { className: 'soulheart-card-help' }, wish.summary || ''),
          h('p', { className: 'soulheart-source-footnote' }, t('persona.wishNotSaved')),
          ...wishBtns) : null);

      const conflictsSection = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('persona.conflictsTitle')),
        view.conflicts.length === 0
          ? h('p', { className: 'soulheart-source-copy' }, t('persona.conflictNone'))
          : h('ul', { className: 'soulheart-list' }, ...view.conflicts.map((item, index) => h('li', { key: `${item.scope}-${item.key}-${index}` }, t('persona.conflictLine', { key: item.key, winner: item.winner })))),
        view.warnings.some((item) => item.code === 'locked-section-too-short') ? h('p', { className: 'soulheart-migration-note' }, t('persona.warningShort')) : null,
        h('details', { style: { marginTop: '10px' } },
          h('summary', { className: 'soulheart-field-label' }, t('persona.effectiveTitle')),
          view.effectivePrompt ? h('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, view.effectivePrompt) : h('p', { className: 'soulheart-source-copy' }, t('persona.effectiveEmpty'))));

      const historySection = h('section', { className: 'soulheart-source-card' },
        h('h3', { className: 'soulheart-source-title' }, t('persona.historyTitle')),
        view.history.length === 0
          ? h('p', { className: 'soulheart-source-copy' }, t('persona.historyEmpty'))
          : h('ul', { className: 'soulheart-list' }, ...view.history.map((entry) => h('li', { key: `${entry.revision}-${entry.action}` },
            `${entry.revision} · ${entry.action || '—'} · ${entry.summary || ''} `,
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled, onClick: () => review('rollback', { revision: entry.revision }) }, t('persona.rollback'))))));

      const transferSection = h('section', { className: 'soulheart-source-card' },
        h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled, onClick: exportVisible ? () => setExportVisible(false) : showExport }, t(exportVisible ? 'persona.exportHide' : 'persona.exportRedacted')),
        h('p', { className: 'soulheart-card-help' }, t('persona.exportHint')),
        exportVisible ? h('textarea', { readOnly: true, rows: 6, className: 'soulheart-input', value: exportText, 'aria-label': t('persona.exportCopy') }) : null,
        h('h4', { className: 'soulheart-source-title' }, t('persona.importTitle')),
        h('p', { className: 'soulheart-card-help' }, t('persona.importHint')),
        field('soulheart-persona-import', t('persona.importTitle'), 'textarea', importText, (event) => setImportText(event.target.value)),
        h('button', {
          type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled,
          onClick: () => { try { const document = JSON.parse(importText); review('import', { document }); } catch { setError(t('persona.importInvalid')); } },
        }, t('persona.importPreview')));

      const previewCard = preview ? h('section', { className: 'soulheart-source-card', role: 'status' },
        h('h3', { className: 'soulheart-source-title' }, t('persona.previewTitle')),
        h('p', { className: 'soulheart-source-copy' }, preview.summary || ''),
        h('details', { open: true }, h('summary', { className: 'soulheart-field-label' }, t('persona.previewDiff')),
          h('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, JSON.stringify(preview.diff, null, 2))),
        h('p', { className: 'soulheart-source-footnote' }, t('persona.wishNotSaved')),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          h('button', { type: 'button', className: 'soulheart-button', disabled, onClick: confirmPreview }, t('persona.confirm')),
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled, onClick: cancelPreview }, t('persona.cancel')))) : null;

      return h('div', panelProps,
        head,
        ...lines,
        h('p', { className: 'soulheart-pill', style: { display: 'inline-block', marginBottom: '10px' } }, t('persona.badge')),
        previewCard,
        hostSection,
        wishSection,
        preferencesSection,
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, t('persona.sourceTitle')),
          view.sources.length === 0 ? h('p', { className: 'soulheart-source-copy' }, t('persona.sourceEmpty')) : h('ul', { className: 'soulheart-list', style: { listStyle: 'none', padding: 0 } }, ...sources),
          sourceForm),
        conflictsSection,
        historySection,
        transferSection);
    }

    function DiaryPanel({ t, lang, call, data, onRefresh }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const diaryContext = data?.diaryContext ?? null;
      const scopeFields = (nextAudience = audience) => diaryContext?.workspaceId && diaryContext?.sessionId
        ? { workspaceId: diaryContext.workspaceId, sessionId: diaryContext.sessionId, contextAudience: nextAudience } : null;
      const noScope = L('当前没有可信的 Host 日记作用域；请从已注册的工作区和会话打开。', 'No trusted Host diary scope is available.');
      const [audience, setAudience] = React.useState('owner');
      const [view, setView] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [perspective, setPerspective] = React.useState('feeling');
      const [body, setBody] = React.useState('');
      const [preview, setPreview] = React.useState(null);
      const [review, setReview] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [editingId, setEditingId] = React.useState('');
      const [reflectId, setReflectId] = React.useState('');
      const [timedMinutes, setTimedMinutes] = React.useState(30);
      async function load(next = audience) {
        setLoading(true); setError('');
        try {
          const fields = scopeFields(next);
          if (!fields) { setView(null); setError(noScope); return; }
          const result = await call('diary.view', fields);
          if (!result?.ok) { setView(null); setError(result?.code || 'diary-view-failed'); return; }
          setView(result);
        } catch (err) { setView(null); setError(err instanceof Error ? err.message : String(err)); }
        finally { setLoading(false); }
      }
      React.useEffect(() => { void load(audience); }, [audience, diaryContext?.workspaceId, diaryContext?.sessionId]);
      async function run(task) {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try { await task(); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function previewCompose() {
        await run(async () => {
          const action = editingId ? 'revise' : reflectId ? 'reflect' : 'add';
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const input = {
            ...fields, author: 'user',
            perspective, body, occurredAt: new Date().toISOString(), sourceKind: 'manual',
            ...(editingId ? { id: editingId } : {}), ...(reflectId ? { parentId: reflectId } : {}),
          };
          const result = await call('diary.preview', { action, input, ...fields });
          if (!result?.ok) { setError(result?.code || 'diary-preview-failed'); return; }
          setPreview({ ...result, action });
          setNotice(L('已生成预览，尚未写盘。', 'Preview created; nothing has been written.'));
        });
      }
      async function previewDelete(entry) {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const result = await call('diary.preview', { action: 'delete', input: { ...fields, id: entry.id }, ...fields });
          if (!result?.ok) { setError(result?.code || 'diary-preview-failed'); return; }
          setPreview({ ...result, action: 'delete' });
          setNotice(L('删除需要再次明确确认。', 'Deletion needs a second explicit confirmation.'));
        });
      }
      async function confirmPreview() {
        if (!preview) return;
        await run(async () => {
          const result = await call('diary.apply', {
            previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
          });
          if (!result?.ok) { setError(result?.code || 'diary-apply-failed'); return; }
          const action = preview.action;
          const wasDelete = action === 'delete'; setPreview(null); setReview(null);
          if (!wasDelete && action !== 'schedule-review' && action !== 'restore') { setBody(''); if (action === 'revise' || action === 'reflect') { setEditingId(''); setReflectId(''); } }
          setNotice(action === 'delete' ? L('已删除。', 'Deleted.') : action === 'restore' ? L('已从备份恢复；仅当前作用域。', 'Backup restored for this scope only.') : action === 'schedule-review' ? L('已保存定时回顾；只提醒，不写正文，不调用模型。', 'Timed review saved; reminder only, no writing, no model call.') : L('已保存并回读。', 'Saved and read back.'));
          await load(audience); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function reviewEntry(entry) {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const result = await call('diary.review', { ...fields, id: entry.id });
          if (!result?.ok) { setError(result?.code || 'diary-review-failed'); return; }
          setReview(result);
          setNotice(L('只回顾，不写盘。', 'Review only; nothing was written.'));
        });
      }
      async function exportDiary(format) {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const result = await call('diary.export', { ...fields, format });
          if (!result?.ok) { setError(result?.code || 'diary-export-failed'); return; }
          if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
            const blob = new Blob([result.content], { type: format === 'json' ? 'application/json' : 'text/markdown' });
            const url = URL.createObjectURL(blob); const a = document.createElement('a');
            a.href = url; a.download = `soulheart-f-diary-${audience}.${format === 'json' ? 'json' : 'md'}`;
            a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
          }
          setNotice(L(`已导出 ${result.count} 条，仅当前受众。`, `Exported ${result.count} entries for this audience only.`));
        });
      }
      async function exportBackup() {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const result = await call('diary.backup', fields);
          if (!result?.ok) { setError(result?.code || 'diary-backup-failed'); return; }
          if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
            const blob = new Blob([JSON.stringify(result.backup, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob); const a = document.createElement('a');
            a.href = url; a.download = `soulheart-f-diary-backup-${audience}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
          }
          setNotice(L(`已导出备份 ${result.count} 条；只含当前作用域。`, `Backup exported for ${result.count} entries in this scope only.`));
        });
      }
      async function previewBackupRestore(event) {
        const file = event?.target?.files?.[0]; if (!file) return;
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const text = await file.text();
          const result = await call('diary.preview', { action: 'restore', input: { ...fields, backup: text }, ...fields });
          if (!result?.ok) { setError(result?.code || 'diary-restore-preview-failed'); return; }
          setPreview({ ...result, action: 'restore' });
          setNotice(L(`备份预览：将恢复 ${result.preview?.acceptedCount ?? 0} 条，跳过 ${result.preview?.rejected?.length ?? 0} 条。确认前不写盘。`, `Backup preview: ${result.preview?.acceptedCount ?? 0} to restore, ${result.preview?.rejected?.length ?? 0} skipped. Nothing is written until confirm.`));
        });
        if (event?.target) { try { event.target.value = ''; } catch {} }
      }
      async function previewTimedReview() {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const minutes = Number(timedMinutes);
          if (!Number.isFinite(minutes) || minutes <= 0) { setError(L('请输入正数的分钟数。', 'Enter a positive number of minutes.')); return; }
          const result = await call('diary.preview', { action: 'schedule-review', input: { ...fields, dueAtUtcMs: Date.now() + minutes * 60000 }, ...fields });
          if (!result?.ok) { setError(result?.code || 'diary-timed-review-failed'); return; }
          setPreview({ ...result, action: 'schedule-review' });
          setNotice(L('定时回顾预览：到点只提醒，不写正文，不调用模型。', 'Timed review preview: reminder only at due time; no writing and no model call.'));
        });
      }
      async function cancelTimedReviews() {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const result = await call('diary.cancelTimedReview', { ...fields, confirm: true });
          if (!result?.ok) { setError(result?.code || 'diary-timed-cancel-failed'); return; }
          setNotice(L(`已取消本作用域 ${result.removedCount ?? 0} 个定时回顾。`, `Cancelled ${result.removedCount ?? 0} timed reviews in this scope.`));
          await load(audience);
        });
      }
      const entries = view?.entries ?? [];
      return h('div', { className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-diary', 'aria-labelledby': 'soulheart-tab-button-diary' },
        h('h2', { className: 'soulheart-section-title' }, L('F 日记', 'F diary')),
        h('p', { className: 'soulheart-section-sub' }, L('本地手动日记可完全离线使用；每个出口都按当前受众过滤。预览不写盘。', 'The manual diary works fully offline; every read and export is filtered by the current audience. Preview writes nothing.')),
        error ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'soulheart-message soulheart-message-ok', role: 'status' }, notice) : null,
        h('section', { className: 'soulheart-source-card' },
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-diary-audience' }, L('当前受众（本地上下文）', 'Current audience (local context)')),
          h('input', { id: 'soulheart-diary-audience', className: 'soulheart-input', value: audience, onChange: (e) => { setAudience(e.target.value); setPreview(null); setReview(null); setEditingId(''); setReflectId(''); } }),
          h('p', { className: 'soulheart-source-footnote', role: 'status' }, diaryContext?.workspaceId && diaryContext?.sessionId
            ? L(`Host 下发作用域：${diaryContext.workspaceId} / ${diaryContext.sessionId}`, `Host-issued scope: ${diaryContext.workspaceId} / ${diaryContext.sessionId}`)
            : noScope),
          view && view.quarantinedCount > 0 ? h('p', { className: 'soulheart-source-copy' }, L(`${view.quarantinedCount} 条被隔离；不可读取。`, `${view.quarantinedCount} entries quarantined; not readable.`)) : null,
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => load(audience) }, L('刷新日记', 'Refresh diary')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => exportDiary('json') }, L('导出 JSON', 'Export JSON')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => exportDiary('markdown') }, L('导出 Markdown', 'Export Markdown')))),
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, editingId ? L('修订日记（保存后保留旧版）', 'Revise diary (old version is kept)') : reflectId ? L('追加理解（原记录不变）', 'Append understanding (original stays)') : L('手动新增', 'Manual entry')),
          (editingId || reflectId) ? h('p', { className: 'soulheart-source-copy', role: 'status' }, L(`当前模式：${editingId ? '修订' : '追加理解'}。确认前不会写盘。`, `Current mode: ${editingId ? 'revise' : 'append understanding'}. Nothing is written until confirm.`)) : null,
          (editingId || reflectId) ? h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setEditingId(''); setReflectId(''); setPreview(null); setBody(''); setNotice(''); } }, L('取消编辑模式', 'Cancel edit mode'))) : null,
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-diary-perspective' }, L('区分：事实 / 观察 / 推断 / 感受', 'Perspective: fact / observation / inference / feeling')),
          h('select', { id: 'soulheart-diary-perspective', className: 'soulheart-input', value: perspective, onChange: (e) => setPerspective(e.target.value) },
            ...['fact', 'observation', 'inference', 'feeling'].map((item) => h('option', { key: item, value: item }, item))),
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-diary-body' }, L('正文', 'Text')),
          h('textarea', { id: 'soulheart-diary-body', className: 'soulheart-input', rows: 4, value: body, onChange: (e) => { setBody(e.target.value); setPreview(null); } }),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: previewCompose }, editingId ? L('预览修订日记', 'Preview diary revision') : reflectId ? L('预览追加理解', 'Preview appended understanding') : L('预览新增日记', 'Preview new diary entry')))),
        preview ? h('section', { className: 'soulheart-source-card', 'aria-live': 'polite' },
          h('h3', { className: 'soulheart-source-title' }, preview.action === 'delete' ? L('待确认：删除', 'Pending: delete') : preview.action === 'revise' ? L('待确认：修订', 'Pending: revise') : preview.action === 'reflect' ? L('待确认：追加理解', 'Pending: append understanding') : preview.action === 'restore' ? L('待确认：从备份恢复', 'Pending: restore backup') : preview.action === 'schedule-review' ? L('待确认：定时回顾', 'Pending: timed review') : L('待确认：保存日记', 'Pending: save diary')),
          h('p', { className: 'soulheart-source-copy' }, preview.summary),
          h('p', { className: 'soulheart-source-copy' }, L('尚未写盘；确认前可取消。', 'Nothing is written yet; you can still reject this preview.')),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: confirmPreview }, preview.action === 'delete' ? L('确认删除日记', 'Confirm diary delete') : preview.action === 'revise' ? L('确认保存修订', 'Confirm diary revision') : preview.action === 'reflect' ? L('确认追加理解', 'Confirm appended understanding') : preview.action === 'restore' ? L('确认恢复备份', 'Confirm backup restore') : preview.action === 'schedule-review' ? L('确认预约定时回顾', 'Confirm timed review') : L('确认保存日记', 'Confirm diary save')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setPreview(null); setNotice(''); } }, L('拒绝（丢弃预览）', 'Reject (discard preview)')))) : null,
        review ? h('section', { className: 'soulheart-source-card', role: 'status' },
          h('h3', { className: 'soulheart-source-title' }, L('只回顾（未写入）', 'Review only (not written)')),
          h('p', { className: 'soulheart-source-copy' }, review.body),
          h('p', { className: 'soulheart-source-footnote' }, `${review.perspective} · ${review.author} · rev ${review.revision}`)) : null,
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('定时回顾（单列授权）', 'Timed review (separate authorization)')),
          h('p', { className: 'soulheart-source-copy' }, L('只保存到点提醒；不会自动写正文，也不会唤醒模型。到期提醒只在本 Host 作用域可见。', 'Only a due-time reminder is saved; nothing is written automatically and no model is woken. The reminder is visible only in this Host scope.')),
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-diary-timed-minutes' }, L('多少分钟后提醒', 'Remind after how many minutes')),
          h('input', { id: 'soulheart-diary-timed-minutes', type: 'number', min: 1, max: 43200, className: 'soulheart-input', value: timedMinutes, onChange: (e) => setTimedMinutes(e.target.value) }),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: previewTimedReview }, L('预约定时回顾', 'Schedule timed review')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: cancelTimedReviews }, L('取消本作用域定时回顾', 'Cancel timed reviews in this scope'))),
          view?.dueReviewCount > 0 ? h('p', { className: 'soulheart-source-copy', role: 'status' }, L('定时回顾已到：只提醒，不自动写，也不调用模型。', 'Timed review is due: reminder only; nothing is written and no model is called.')) : null,
          view?.nextTimedReviewAtUtcMs ? h('p', { className: 'soulheart-source-footnote' }, L(`下次提醒：${formatDateTime(view.nextTimedReviewAtUtcMs, lang)}`, `Next reminder: ${formatDateTime(view.nextTimedReviewAtUtcMs, lang)}`)) : null),
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('备份恢复（仅当前 Host 作用域）', 'Backup and restore (this Host scope only)')),
          h('p', { className: 'soulheart-source-copy' }, L('备份只含当前作用域内可见的记录。恢复要求作用域完全一致；已删除的墓碑和已撤权内容不会因旧备份复活。', 'A backup contains only records visible in this scope. Restore requires an exact scope match; deleted tombstones and revoked content never come back from an old backup.')),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: exportBackup }, L('导出备份', 'Export backup')),
            h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-diary-backup-file' }, L('选择备份文件恢复…', 'Choose backup file to restore…'))),
          h('input', { id: 'soulheart-diary-backup-file', type: 'file', accept: '.json,application/json', className: 'soulheart-input', onChange: previewBackupRestore })),
        h('h3', { className: 'soulheart-source-title' }, L('当前受众可读的日记', 'Diary entries visible to this audience')),
        loading ? h('p', { className: 'soulheart-source-copy' }, L('正在读取…', 'Loading…')) : null,
        !loading && entries.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('还没有日记记录。', 'No diary entries yet.')) : null,
        ...entries.map((entry) => h('article', { className: 'soulheart-source-card', key: entry.id },
          h('p', { className: 'soulheart-source-copy' }, entry.body),
          h('p', { className: 'soulheart-source-footnote' }, `${entry.perspective} · ${entry.author} · rev ${entry.revision} · ${entry.audience.join(', ')}${entry.parentId ? ' · ↳ ' + entry.parentId : ''}`),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => reviewEntry(entry) }, L('只回顾（不写）', 'Review only (no write)')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setEditingId(entry.id); setReflectId(''); setPerspective(entry.perspective); setBody(entry.body); setPreview(null); setReview(null); setNotice(L('正在修订；确认前不会写盘。', 'Revising; nothing is written until confirm.')); } }, L('修订…', 'Revise…')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setReflectId(entry.id); setEditingId(''); setPerspective('inference'); setBody(''); setPreview(null); setReview(null); setNotice(L('正在为这条追加理解；原记录不会变化。', 'Appending understanding; the original stays unchanged.')); } }, L('追加理解…', 'Append understanding…')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => previewDelete(entry) }, L('删除…', 'Delete…'))))));
    }

    function AutonomyPanel({ t, lang, data, call, onRefresh }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const current = data?.autonomy ?? null;
      const policy = current?.policy ?? null;
      const [view, setView] = React.useState(current);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [preview, setPreview] = React.useState(null);
      const [confirmStop, setConfirmStop] = React.useState(false);
      const [workspaceId, setWorkspaceId] = React.useState(policy?.workspaceId || data?.diaryContext?.workspaceId || '');
      const [sessionId, setSessionId] = React.useState(policy?.sessionId || data?.diaryContext?.sessionId || '');
      const [audience, setAudience] = React.useState(policy?.audience || 'owner');
      const [sources, setSources] = React.useState({ diaryReview: policy?.sources?.diaryReview !== false, planCheck: policy?.sources?.planCheck !== false });
      const [actions, setActions] = React.useState({
        quiet: true, rest: policy?.allowedActions ? policy.allowedActions.includes('rest') : true,
        review: policy?.allowedActions ? policy.allowedActions.includes('review') : true,
        idea: policy?.allowedActions ? policy.allowedActions.includes('idea') : true,
        diaryWrite: policy?.allowedActions ? policy.allowedActions.includes('diary-write') : false,
      });
      const [limits, setLimits] = React.useState({
        modelEnabled: policy?.model?.enabled ?? true,
        calls: String(policy?.model?.maxCallsPerDay ?? 3), tokens: String(policy?.model?.maxTokensPerDay ?? 2000),
        cost: String(policy?.model?.maxCostMicrosPerDay ?? 1000), time: String(policy?.model?.maxTimeMsPerDay ?? 30000),
        timeout: String(policy?.model?.timeoutMs ?? 5000),
      });
      React.useEffect(() => { if (data?.autonomy) setView(data.autonomy); }, [data?.autonomy]);
      async function refresh() {
        try { const result = await call('autonomy.view'); if (result?.ok) setView(result); else setError(result?.code || 'autonomy-view-failed'); }
        catch (err) { setError(err instanceof Error ? err.message : String(err)); }
      }
      async function run(task) {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try { await task(); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      const number = (value) => Number(value);
      function buildPolicy() {
        const allowed = ['quiet'];
        if (actions.rest) allowed.push('rest'); if (actions.review) allowed.push('review'); if (actions.idea) allowed.push('idea'); if (actions.diaryWrite) allowed.push('diary-write');
        const rc = data?.routine?.config || {};
        return {
          workspaceId, sessionId, audience,
          sources: { diaryReview: Boolean(sources.diaryReview), planCheck: Boolean(sources.planCheck) },
          allowedActions: allowed,
          model: { enabled: Boolean(limits.modelEnabled), maxCallsPerDay: number(limits.calls), maxTokensPerDay: number(limits.tokens), maxCostMicrosPerDay: number(limits.cost), maxTimeMsPerDay: number(limits.time), timeoutMs: number(limits.timeout) },
          suggestionBounds: { minMinutes: 10, maxMinutes: 240 },
          schedule: { baseMinutes: 60, minMinutes: 30, maxMinutes: 120, randomMaxMinutes: 10, routineOffsetMinutes: 0, personaOffsetMinutes: 0, stateRule: { enabled: false, direction: 'none', maxMinutes: 0, dimension: 'energy' }, pauseDuringSleep: true },
          routine: { timeZone: rc.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', sleepAt: rc.sleepAt || '23:00', wakeAt: rc.wakeAt || '07:00', overrides: Array.isArray(rc.overrides) ? rc.overrides : [] },
        };
      }
      async function previewPolicy() {
        await run(async () => {
          const result = await call('autonomy.policyPreview', { policy: buildPolicy() });
          if (!result?.ok) { setError(result?.code || 'autonomy-preview-failed'); return; }
          setPreview(result);
          setNotice(L('授权预览，不启用、不写盘、不调用模型。', 'Authorization preview: not enabled, nothing written, no model call.'));
        });
      }
      async function applyPolicy() {
        if (!preview) return;
        await run(async () => {
          const result = await call('autonomy.policyApply', { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
          if (!result?.ok) { setError(result?.code || 'autonomy-apply-failed'); return; }
          setPreview(null); setNotice(L('自主授权已启用。', 'Autonomous authorization enabled.')); await refresh(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function action(name, payload = {}) {
        await run(async () => {
          const result = await call(`autonomy.${name}`, { ...payload, confirm: true });
          if (!result?.ok) { setError(result?.code || `autonomy-${name}-failed`); await refresh(); if (typeof onRefresh === 'function') onRefresh(); return; }
          setNotice(L('已更新。', 'Updated.')); await refresh(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      const phase = view?.phase || 'off';
      const phaseText = DICTIONARY[lang] && Object.prototype.hasOwnProperty.call(DICTIONARY[lang], `autonomy.phase.${phase}`) ? t(`autonomy.phase.${phase}`) : phase;
      const last = view?.lastDecision?.outcome ? autonomyOutcomeText(t, lang, view.lastDecision.outcome) : L('暂无', 'none');
      const sourceLabels = (view?.userSummary?.sources || []).map((item) => item === 'diary-review' ? L('日记回顾', 'diary review') : L('计划检查', 'plan check'));
      const textField = (id, label, value, setter, type = 'text') => h('div', { key: id },
        h('label', { className: 'soulheart-field-label', htmlFor: id }, label),
        h('input', { id, type, className: 'soulheart-input', value, onChange: (e) => setter(e.target.value) }));
      return h('div', { className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-autonomy', 'aria-labelledby': 'soulheart-tab-button-autonomy' },
        h('h2', { className: 'soulheart-section-title' }, t('autonomy.title')),
        h('p', { className: 'soulheart-section-sub' }, t('autonomy.subtitle')),
        error ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'soulheart-message soulheart-message-ok', role: 'status' }, notice) : null,
        !view ? h('p', { className: 'soulheart-source-copy' }, L('正在读取自主状态…', 'Loading autonomy state…')) : h('section', { className: 'soulheart-source-card' },
          h('p', { className: 'soulheart-source-copy' }, `${L('阶段', 'Phase')}: ${phaseText} · ${view.reason || ''}`),
          h('p', { className: 'soulheart-source-copy' }, `${L('来源', 'Sources')}: ${sourceLabels.length ? sourceLabels.join(' / ') : L('无', 'none')} · ${L('授权版本', 'auth version')} ${view.authorization?.version ?? 0}`),
          h('p', { className: 'soulheart-source-copy' }, `${L('今日模型调用', 'Model calls today')}: ${view.budget?.calls ?? 0}/${view.budget?.limits?.maxCallsPerDay ?? 0} · ${L('Tokens', 'Tokens')} ${view.budget?.tokens ?? 0}/${view.budget?.limits?.maxTokensPerDay ?? 0}`),
          h('p', { className: 'soulheart-source-copy' }, `${L('最近结果', 'Latest outcome')}: ${last}${view.nextDueAtUtcMs ? ' · ' + L('下次 ', 'next ') + formatDateTime(view.nextDueAtUtcMs, lang) : ''}`)),
        view && ['active', 'paused', 'resting'].includes(phase) ? h('section', { className: 'soulheart-source-card' },
          h('div', { className: 'soulheart-actions' },
            phase === 'paused' ? h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => action('resume') }, L('继续自主', 'Resume autonomy')) : null,
            phase === 'active' ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => action('pause') }, L('暂停自主', 'Pause autonomy')) : null,
            phase === 'active' ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => action('rest', { minutes: 30 }) }, L('休息 30 分钟', 'Rest 30 minutes')) : null,
            phase === 'resting' ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => action('endRest') }, L('提前结束休息', 'End rest early')) : null,
            confirmStop
              ? h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => action('cancel') }, L('确认停止自主', 'Confirm stop autonomy'))
              : h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setConfirmStop(true) }, L('停止自主…', 'Stop autonomy…')),
            confirmStop ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setConfirmStop(false) }, L('取消停止', 'Cancel stop')) : null),
          confirmStop ? h('p', { className: 'soulheart-source-copy' }, L('停止会撤销授权并取消重试；不会删除日记。', 'Stopping revokes authorization and cancels retries; diary entries are not deleted.')) : null,
          preview ? null : null) : null,
        view && phase === 'stop-pending' ? h('section', { className: 'soulheart-source-card', role: 'alert' },
          h('h3', { className: 'soulheart-source-title' }, L('停止尚未写入磁盘', 'Stop not persisted yet')),
          h('p', { className: 'soulheart-source-copy' }, L('调度与在途调用已先阻止；本机写入失败，重启保护可能不可用。请重试写入确认。', 'Scheduling and in-flight calls are already blocked, but the local write failed; restart protection may be unavailable. Retry the write.')),
          h('p', { className: 'soulheart-source-footnote' }, `kind=${view.persistencePending?.kind || ''} · persisted=${view.persistencePending?.persisted === true} · restartProtected=${view.persistencePending?.restartProtected === true}`),
          h('div', { className: 'soulheart-actions' },
            view.persistencePending?.kind === 'pause' ? h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => action('pause') }, L('重试暂停', 'Retry pause')) : null,
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => action('cancel') }, view.persistencePending?.kind === 'revoke' ? L('重试停止自主', 'Retry stop autonomy') : L('改为停止自主', 'Stop instead')))) : null,
        view && Array.isArray(view.wishes) && view.wishes.length > 0 ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('许愿（仅记录，不执行，仅当前策略范围）', 'Wishes (recorded, not executed, current policy scope only)')),
          ...view.wishes.slice(-5).map((wish, index) => h('p', { key: `wish-${index}`, className: 'soulheart-source-copy' },
            wish.kind === 'idea' ? (wish.text || L('（空想法）', '(empty idea)')) : L(`建议时间越界：${formatDateTime(wish.suggestedDueAtUtcMs, lang)}`, `Out-of-range suggested time: ${formatDateTime(wish.suggestedDueAtUtcMs, lang)}`)))) : null,
        view && ['off', 'needs-attention'].includes(phase) ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('授权方案（默认关闭）', 'Authorization policy (off by default)')),
          textField('soulheart-autonomy-workspace', L('工作区', 'Workspace'), workspaceId, setWorkspaceId),
          textField('soulheart-autonomy-session', L('会话', 'Session'), sessionId, setSessionId),
          textField('soulheart-autonomy-audience', L('允许访问的受众', 'Allowed audience'), audience, setAudience),
          h('label', { className: 'soulheart-field-label' }, L('可读来源', 'Allowed reading sources')),
          h('label', null, h('input', { type: 'checkbox', checked: sources.diaryReview, onChange: (e) => setSources({ ...sources, diaryReview: e.target.checked }) }), L('日记回顾', 'diary review')),
          h('label', null, h('input', { type: 'checkbox', checked: sources.planCheck, onChange: (e) => setSources({ ...sources, planCheck: e.target.checked }) }), L('计划检查', 'plan check')),
          h('label', { className: 'soulheart-field-label' }, L('允许的动作（都可关闭）', 'Allowed actions (each can be off)')),
          ...['quiet', 'rest', 'review', 'idea', 'diaryWrite'].map((name) => h('label', { key: name }, h('input', {
            type: 'checkbox', checked: actions[name], disabled: name === 'quiet', onChange: (e) => setActions({ ...actions, [name]: e.target.checked }),
          }), L({ quiet: '安静', rest: '休息', review: '回顾', idea: '新想法', diaryWrite: '写日记' }[name], { quiet: 'quiet', rest: 'rest', review: 'review', idea: 'idea', diaryWrite: 'write diary' }[name]))),
          h('label', null, h('input', { type: 'checkbox', checked: limits.modelEnabled, onChange: (e) => setLimits({ ...limits, modelEnabled: e.target.checked }) }), L('允许调用模型（预算硬上限必填）', 'Allow model calls (hard limits required)')),
          h('div', { className: 'soulheart-diary-grid' },
            textField('soulheart-autonomy-calls', L('每日调用上限', 'Daily call cap'), limits.calls, (value) => setLimits({ ...limits, calls: value }), 'number'),
            textField('soulheart-autonomy-tokens', L('每日 Token 上限', 'Daily token cap'), limits.tokens, (value) => setLimits({ ...limits, tokens: value }), 'number'),
            textField('soulheart-autonomy-cost', L('每日费用上限（微单位）', 'Daily cost cap (micros)'), limits.cost, (value) => setLimits({ ...limits, cost: value }), 'number'),
            textField('soulheart-autonomy-time', L('每日时间上限（毫秒）', 'Daily time cap (ms)'), limits.time, (value) => setLimits({ ...limits, time: value }), 'number'),
            textField('soulheart-autonomy-timeout', L('单次超时（毫秒）', 'Per-call timeout (ms)'), limits.timeout, (value) => setLimits({ ...limits, timeout: value }), 'number')),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: previewPolicy }, L('预览自主授权（不启用）', 'Preview autonomy policy (does not enable)'))),
          preview ? h('div', null,
            h('p', { className: 'soulheart-source-copy' }, summary(preview)) ,
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: applyPolicy }, L('确认启用自主', 'Confirm enable autonomy')),
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setPreview(null); setNotice(''); setError(''); } }, L('拒绝（丢弃预览）', 'Reject (discard preview)')))) : null) : null);
    }
    function summary(preview) { return typeof preview?.preview?.summary === 'string' ? preview.preview.summary : ''; }

    function gDraftFromPolicy(policy) {
      const windows = Array.isArray(policy?.quiet?.windows) ? policy.quiet.windows : [];
      return {
        timeZone: policy?.timeZone || (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '') || 'UTC',
        sourceTimedReview: policy?.sources?.timedReview !== false,
        sourceDates: policy?.sources?.dates === true,
        quietMode: policy?.quiet?.mode || 'none',
        quietWindows: windows.map((item) => `${item.start}-${item.end}`).join(', '),
        quietExceptions: Array.isArray(policy?.quiet?.exceptions) ? policy.quiet.exceptions.join(', ') : '',
        daily: policy?.limits?.daily === null || policy?.limits?.daily === undefined ? '' : String(policy.limits.daily),
        weekly: policy?.limits?.weekly === null || policy?.limits?.weekly === undefined ? '' : String(policy.limits.weekly),
        minIntervalMinutes: String((policy?.limits?.minIntervalMs ?? 0) / 60000),
        paceMode: policy?.paceMode || 'fixed', defer: policy?.defer || 'delay',
        dueWindowMinutes: String(policy?.dueWindowMinutes ?? 1440),
        includeExisting: policy?.includeExistingTimedReviews === true,
        text: '',
      };
    }
    function gClockText(value) {
      const match = /^(\d{1,2}):(\d{2})$/.exec(String(value).trim());
      return match && Number(match[1]) <= 23 && Number(match[2]) <= 59 ? `${match[1].padStart(2, '0')}:${match[2]}` : null;
    }

    function GProactivePanel({ t, lang, data, call, onRefresh, onGo }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const diaryContext = data?.diaryContext ?? null;
      const [audience, setAudience] = React.useState('owner');
      const [view, setView] = React.useState(data?.gProactive ?? null);
      const [loading, setLoading] = React.useState(true);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [preview, setPreview] = React.useState(null);
      const [stopArm, setStopArm] = React.useState(false);
      const [synthetic, setSynthetic] = React.useState(null);
      const [draft, setDraft] = React.useState(() => gDraftFromPolicy(data?.gProactive?.policy ?? null));
      const scopeFields = (nextAudience = audience) => diaryContext?.workspaceId && diaryContext?.sessionId
        ? { workspaceId: diaryContext.workspaceId, sessionId: diaryContext.sessionId, contextAudience: nextAudience } : null;
      const loadSeq = React.useRef(0);
      const scopeKeyRef = React.useRef('');
      const scopeKeyNow = (fields) => fields ? `${fields.workspaceId}\u0000${fields.sessionId}\u0000${fields.contextAudience}` : '';
      scopeKeyRef.current = diaryContext?.workspaceId && diaryContext?.sessionId
        ? scopeKeyNow({ workspaceId: diaryContext.workspaceId, sessionId: diaryContext.sessionId, contextAudience: audience }) : '';
      const noScope = L('当前没有可信的 Host 作用域；请从已注册的工作区和会话打开。', 'No trusted Host scope is available.');
      async function load(nextAudience = audience) {
        const fields = scopeFields(nextAudience); const seq = ++loadSeq.current;
        setLoading(true); setError('');
        if (!fields) { setView(null); setError(noScope); setLoading(false); return; }
        const requestedScope = scopeKeyNow(fields);
        try {
          const result = await call('g.view', fields);
          if (seq !== loadSeq.current || scopeKeyRef.current !== requestedScope) return;
          if (!result?.ok) { setView(null); setError(result?.code || 'g-view-failed'); return; }
          if (result.scope?.workspaceId !== fields.workspaceId || result.scope?.sessionId !== fields.sessionId || result.scope?.contextAudience !== fields.contextAudience) {
            setView(null); setError('g-scope-mismatch'); return;
          }
          setView(result); setDraft(gDraftFromPolicy(result.policy));
        } catch (err) { if (seq === loadSeq.current && scopeKeyRef.current === requestedScope) { setView(null); setError(err instanceof Error ? err.message : String(err)); } }
        finally { if (seq === loadSeq.current && scopeKeyRef.current === requestedScope) setLoading(false); }
      }
      React.useEffect(() => {
        loadSeq.current += 1;
        setView(null); setDraft(gDraftFromPolicy(null)); setPreview(null); setStopArm(false); setSynthetic(null); setNotice(''); setError('');
        void load(audience);
      }, [audience, diaryContext?.workspaceId, diaryContext?.sessionId]);
      React.useEffect(() => {
        const candidate = data?.gProactive; const fields = scopeFields();
        if (!candidate?.ok || !fields || !candidate.scope) return;
        if (candidate.scope.workspaceId !== fields.workspaceId || candidate.scope.sessionId !== fields.sessionId || candidate.scope.contextAudience !== fields.contextAudience) return;
        setView(candidate); setDraft(gDraftFromPolicy(candidate.policy));
      }, [data?.gProactive, audience, diaryContext?.workspaceId, diaryContext?.sessionId]);
      async function run(task) {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try { await task(); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      function parseCap(value) { const textValue = String(value).trim(); return textValue === '' ? null : Number(textValue); }
      function parsedWindows() {
        return String(draft.quietWindows).split(/[,，;；\n]+/).map((item) => item.trim()).filter(Boolean).map((token) => {
          const match = /^([0-9]{1,2}:[0-9]{2})\s*(?:-|–|—|~|到)\s*([0-9]{1,2}:[0-9]{2})$/.exec(token);
          if (!match) return null; const start = gClockText(match[1]); const end = gClockText(match[2]);
          return start && end ? { start, end } : null;
        }).filter(Boolean);
      }
      function buildPolicy() {
        const fields = scopeFields(); if (!fields) return null;
        return {
          ...fields, sources: { timedReview: Boolean(draft.sourceTimedReview), dates: Boolean(draft.sourceDates) }, channel: 'local-reminder-center',
          timeZone: String(draft.timeZone || '').trim(),
          quiet: { mode: draft.quietMode, windows: parsedWindows(),
            exceptions: String(draft.quietExceptions).split(/[,，;；\n]+/).map((item) => item.trim()).filter(Boolean) },
          limits: { daily: parseCap(draft.daily), weekly: parseCap(draft.weekly), minIntervalMs: Math.max(0, Number(draft.minIntervalMinutes) || 0) * 60000 },
          paceMode: draft.paceMode, defer: draft.defer, dueWindowMinutes: Number(draft.dueWindowMinutes),
          includeExistingTimedReviews: Boolean(draft.includeExisting), mergeSameBatch: true,
        };
      }
      async function previewPolicy() {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const startedScope = scopeKeyNow(fields);
          const policy = buildPolicy(); if (!policy) { setError(noScope); return; }
          const result = await call('g.policyPreview', { ...fields, policy, text: draft.text });
          if (scopeKeyRef.current !== startedScope) return;
          if (!result?.ok) {
            setError(result?.code === 'g-rule-clarification-required'
              ? `${L('这句话还无法确定，请改写或只用手动表单：', 'Cannot determine this sentence; rewrite it or use the manual form:')} ${(result.unknownClauses || []).join(' / ')}`
              : (result?.code || 'g-policy-preview-failed'));
            return;
          }
          setPreview(result);
          setNotice(L('已生成 G 设置预览；尚未启用，也未授予任何发送权限。', 'G policy preview created; nothing is enabled and no sending permission was granted.'));
        });
      }
      async function applyPolicy() {
        if (!preview) return;
        await run(async () => {
          const startedScope = scopeKeyRef.current;
          const result = await call('g.policyApply', { previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
          if (scopeKeyRef.current !== startedScope) return;
          if (!result?.ok) { setError(result?.code || 'g-policy-apply-failed'); return; }
          setPreview(null); setNotice(L('G 授权已保存。真实来源仍只会在本插件提醒中心显示，仅打开/刷新后可见。', 'G authorization saved. The real source appears only in this plugin reminder centre, only after opening/refreshing.'));
          await load(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function statusAction(name) {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const startedScope = scopeKeyNow(fields);
          const result = await call(`g.${name}`, { ...fields, confirm: true, authorizationVersion: view?.authorization?.version });
          if (scopeKeyRef.current !== startedScope) return;
          if (!result?.ok) { setError(result?.code || `g-${name}-failed`); await load(); if (typeof onRefresh === 'function') onRefresh(); return; }
          setNotice(name === 'pause' ? L('G 已暂停。', 'G paused.') : L('G 已恢复。', 'G resumed.'));
          await load(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function stopG() {
        if (!stopArm) { setStopArm(true); return; }
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const startedScope = scopeKeyNow(fields);
          const result = await call('g.stop', { ...fields, confirm: true, authorizationVersion: view?.authorization?.version });
          if (scopeKeyRef.current !== startedScope) return;
          if (!result?.ok) {
            const protection = result?.restartProtected === true
              ? L('（停止未写入，但 stop-intent 已记录，重启后仍受保护；请重试停止）', ' (stop was not written, but a stop-intent is recorded and should remain protected after restart; retry stop)')
              : result?.restartProtected === false
                ? L('（停止与 stop-intent 都未写入；当前仅本进程阻止，重启后可能恢复并投递。请立即重试停止）', ' (neither stop nor stop-intent was written; only this process blocks delivery and a restart may resume it. Retry stop now)')
                : L('（停止未写入，重启保护状态未知；当前仅本进程阻止。请重试停止并核对状态）', ' (stop was not written and restart protection is unknown; only this process blocks delivery. Retry stop and check the state)');
            setError(`${result?.code || 'g-stop-failed'}${result?.persisted === false ? protection : ''}`);
            await load(); if (typeof onRefresh === 'function') onRefresh(); return;
          }
          setStopArm(false); setNotice(L('G 已立即停止。排队提醒不会补发。', 'G stopped immediately. Queued reminders will not be backfilled.'));
          await load(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function dismiss(reminderId, isDateReminder = false) {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const startedScope = scopeKeyNow(fields);
          const result = await call('g.dismissReminder', { ...fields, reminderId, confirm: true });
          if (scopeKeyRef.current !== startedScope) return;
          if (!result?.ok) { setError(result?.code || 'g-dismiss-failed'); return; }
          setNotice(isDateReminder
            ? L('已关闭这条纪念日提醒；纪念日记录不受影响。', 'Anniversary reminder dismissed; the anniversary record is unchanged.')
            : L('已关闭这条本地提醒；F 的预约不受影响。', 'Local reminder dismissed; the F appointment is unchanged.'));
          await load(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function openDiary() {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const startedScope = scopeKeyNow(fields);
          const check = await call('diary.view', fields);
          if (scopeKeyRef.current !== startedScope) return;
          if (!check?.ok) { setError(check?.code || 'diary-scope-denied'); return; }
          if (typeof onGo === 'function') onGo('diary');
        });
      }
      async function openDates() {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const startedScope = scopeKeyNow(fields);
          const check = await call('dates.view', fields);
          if (scopeKeyRef.current !== startedScope) return;
          if (!check?.ok) { setError(check?.code || 'dates-scope-denied'); return; }
          if (typeof onGo === 'function') onGo('dates');
        });
      }
      async function syntheticPreview() {
        await run(async () => {
          const fields = scopeFields(); if (!fields) { setError(noScope); return; }
          const startedScope = scopeKeyNow(fields);
          const result = await call('g.syntheticPreview', { ...fields, candidate: {
            eventId: 'ui-synthetic', category: 'synthetic-share', kind: 'new-message', evidence: true, source: 'autonomous-synthetic',
          } });
          if (scopeKeyRef.current !== startedScope) return;
          if (!result?.ok) { setError(result?.code || 'g-synthetic-preview-failed'); return; }
          setSynthetic(result); setNotice(L('合成事件仅作预览，不写入、不发送、不冒充真实意愿。', 'Synthetic candidate preview only: nothing written, sent, or presented as real volition.'));
        });
      }
      const field = (id, label, value, setter, type = 'text') => h('div', { key: id },
        h('label', { className: 'soulheart-field-label', htmlFor: id }, label),
        h('input', { id, type, className: 'soulheart-input', value, onChange: (e) => setter(e.target.value) }));
      const selectField = (id, label, value, setter, options) => h('div', { key: id },
        h('label', { className: 'soulheart-field-label', htmlFor: id }, label),
        h('select', { id, className: 'soulheart-input', value, onChange: (e) => setter(e.target.value) },
          ...options.map((option) => h('option', { key: option.value, value: option.value }, option.label))));
      const phaseLabels = lang === 'zh'
        ? { off: '未启用', active: '已启用', paused: '已暂停', stopped: '已停止', 'stop-pending': '停止待写入' }
        : { off: 'off', active: 'active', paused: 'paused', stopped: 'stopped', 'stop-pending': 'stop-pending' };
      const outcomeLabels = lang === 'zh'
        ? { 'stored-local': '已存入本地', 'channel-accepted': '通道受理', delivered: '确认送达', unknown: '结果未知', failed: '失败', deferred: '延后', merged: '已合并', quiet: '安静', expired: '已过期', cancelled: '已取消', unauthorized: '未授权' }
        : { 'stored-local': 'stored locally', 'channel-accepted': 'channel accepted', delivered: 'delivered', unknown: 'unknown', failed: 'failed', deferred: 'deferred', merged: 'merged', quiet: 'quiet', expired: 'expired', cancelled: 'cancelled', unauthorized: 'unauthorized' };
      const phase = view?.phase || 'off';
      const restartProtected = view?.stopProtection?.restartProtected ?? null;
      const reminders = Array.isArray(view?.reminders) ? view.reminders : [];
      const events = Array.isArray(view?.events) ? view.events.slice(-6).reverse() : [];
      const dateSource = view?.dateSource ?? null;
      return h('div', { className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-g', 'aria-labelledby': 'soulheart-tab-button-g' },
        h('h2', { className: 'soulheart-section-title' }, L('G 主动沟通', 'G proactive communication')),
        h('p', { className: 'soulheart-section-sub' }, L('默认关闭；可分别读取 F 已确认的定时回顾元数据，以及已单独授权的日期/纪念日提醒节点，不复制正文。唯一通道是插件内提醒中心，只在打开或刷新后可见，不宣称后台唤醒、外部送达或送达确认。', 'Off by default. It may read confirmed F timed-review metadata and separately authorized date/anniversary reminder nodes, never diary bodies. The only channel is this in-plugin reminder centre; visible only after opening/refreshing, with no background wakeup, external delivery or delivery confirmation claim.')),
        error ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'soulheart-message soulheart-message-ok', role: 'status' }, notice) : null,
        h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-g-audience' }, L('当前受众（本地上下文）', 'Current audience (local context)')),
        h('input', { id: 'soulheart-g-audience', className: 'soulheart-input', value: audience, onChange: (e) => { setAudience(e.target.value); setPreview(null); setStopArm(false); setSynthetic(null); setNotice(''); setError(''); setView(null); } }),
        h('p', { className: 'soulheart-source-footnote', role: 'status' }, diaryContext?.workspaceId && diaryContext?.sessionId
          ? L(`Host 下发作用域：${diaryContext.workspaceId} / ${diaryContext.sessionId}`, `Host-issued scope: ${diaryContext.workspaceId} / ${diaryContext.sessionId}`) : noScope),
        loading ? h('p', { className: 'soulheart-source-copy' }, L('正在读取 G 状态…', 'Loading G state…')) : null,
        view ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('授权与通道', 'Authorization and channel')),
          h('p', { className: 'soulheart-source-copy' }, `${L('阶段', 'Phase')}: ${phaseLabels[phase] || phase} · ${L('授权版本', 'auth version')} ${view.authorization?.version ?? 0}`),
          h('p', { className: 'soulheart-source-copy' }, view.source?.available
            ? (view.source?.blocked ? L('F 来源上下文已撤权：提醒已失效，不投递。', 'F source context is revoked: reminders invalidated, no delivery.') : L(`F 定时回顾可用：${view.source.timedReviewCount} 个，当前可纳入 ${view.source.eligibleCount} 个。`, `F timed reviews available: ${view.source.timedReviewCount}; eligible now: ${view.source.eligibleCount}.`))
            : L('真实 F 来源当前不可读，因而不会投递；可仍查看状态或用合成事件预览。', 'The real F source is unreadable, so nothing will be delivered; state and synthetic preview remain available.')),
          dateSource ? h('p', { className: 'soulheart-source-copy' }, L(
            `日期/纪念日来源：${dateSource.blocked ? '已阻断' : dateSource.enabled !== true ? '未启用（未读取）' : dateSource.available ? '可用' : '不可读'} · 策略启用 ${dateSource.enabled ? '是' : '否'} · 当前 ${dateSource.eventCount ?? 0} 个，可纳入 ${dateSource.eligibleCount ?? 0} 个${Number.isFinite(dateSource.nextDueAtUtcMs) ? ` · 下次 ${formatDateTime(dateSource.nextDueAtUtcMs, lang)}` : ''}${dateSource.reason ? ` · ${dateSource.reason}` : ''}`,
            `Date/anniversary source: ${dateSource.blocked ? 'blocked' : dateSource.enabled !== true ? 'disabled (not read)' : dateSource.available ? 'available' : 'unreadable'} · policy enabled ${dateSource.enabled ? 'yes' : 'no'} · ${dateSource.eventCount ?? 0} entries, ${dateSource.eligibleCount ?? 0} eligible${Number.isFinite(dateSource.nextDueAtUtcMs) ? ` · next ${formatDateTime(dateSource.nextDueAtUtcMs, lang)}` : ''}${dateSource.reason ? ` · ${dateSource.reason}` : ''}`))
            : h('p', { className: 'soulheart-source-copy' }, L('当前 Host 未返回日期来源状态；日期提醒不会被推断为已启用。', 'This Host does not report date-source status; date reminders are not assumed enabled.')),
          view.source?.available ? h('p', { className: 'soulheart-source-footnote' }, L('通道：本地提醒中心；后台推送 不可用 · 外部送达 不可用 · 送达确认 不可用', 'Channel: local reminder centre; background push unavailable · external delivery unavailable · delivery confirmation unavailable')) : null,
          h('p', { className: 'soulheart-source-footnote' }, `${L('今日', 'Today')}: ${view.usage?.dailyCount ?? 0}/${view.usage?.limits?.daily === null ? '∞' : view.usage?.limits?.daily ?? '—'} · ${L('本周', 'This week')}: ${view.usage?.weeklyCount ?? 0}/${view.usage?.limits?.weekly === null ? '∞' : view.usage?.limits?.weekly ?? '—'}`),
          view.nextEvaluationAtUtcMs ? h('p', { className: 'soulheart-source-footnote' }, L(`下次可提醒：${formatDateTime(view.nextEvaluationAtUtcMs, lang)}`, `Next eligible reminder: ${formatDateTime(view.nextEvaluationAtUtcMs, lang)}`)) : null,
          view.pendingCount > 0 ? h('p', { className: 'soulheart-source-copy', role: 'status' }, L(`${view.pendingCount} 条投递结果待核对；不会自动重发。`, `${view.pendingCount} delivery result(s) await checking; no automatic resend.`)) : null,
          view.deliveryError ? h('p', { className: 'soulheart-source-copy', role: 'alert' }, L(`最近一次写入/投递需要注意：${view.deliveryError.code || ''} ${view.deliveryError.reason || ''}`, `Latest write/delivery needs attention: ${view.deliveryError.code || ''} ${view.deliveryError.reason || ''}`)) : null,
          phase === 'stop-pending' ? h('p', { className: 'soulheart-source-copy', role: 'alert' },
            restartProtected === true
              ? L('已立即阻止新投递，但停止尚未写入磁盘；stop-intent 已记录，重启后仍应为 stop-pending。请重试停止。', 'New delivery is blocked immediately, but the stop is not on disk yet. A stop-intent guard is recorded and should keep it pending after restart. Retry stop.')
              : restartProtected === false
                ? L('已立即阻止新投递，但停止与 stop-intent 都未写入磁盘；当前阻止仅在本进程有效，重启后可能回到已启用并继续投递。请立即重试停止。', 'New delivery is blocked only in this process: neither the stop nor the stop-intent was written. A restart may return to active and deliver again. Retry stop now.')
                : L('已立即阻止新投递，但暂时无法确认 stop-intent 是否写入；重启后可能回到已启用并继续投递。请重试停止并核对状态。', 'New delivery is blocked immediately, but it is not confirmed whether the stop-intent was written. A restart may return to active and deliver again. Retry stop and check the state.')) : null,
          h('div', { className: 'soulheart-actions' },
            phase === 'active' ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => statusAction('pause') }, L('暂停 G', 'Pause G')) : null,
            phase === 'paused' ? h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => statusAction('resume') }, L('恢复 G', 'Resume G')) : null,
            ['active', 'paused', 'stop-pending'].includes(phase) ? (stopArm
              ? h('span', null,
                h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: stopG }, L('确认立即停止 G', 'Confirm stop G')),
                h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setStopArm(false) }, L('取消停止', 'Cancel stop')))
              : h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setStopArm(true) }, L('立即停止 G…', 'Stop G now…'))) : null),
          stopArm ? h('p', { className: 'soulheart-source-copy' }, L('停止会撤销 G 的授权、隐藏旧提醒并让排队项作废；不会取消你在 F 里的预约。', 'Stopping revokes G authorization, hides old reminders and invalidates queued items; it does not cancel F appointments.')) : null) : null,
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('本地提醒中心', 'Local reminder centre')),
          h('p', { className: 'soulheart-source-copy' }, L('只显示最小提醒：F 日记回顾到期元数据，以及已单独授权的日期/纪念日提醒。不复制日记正文；日期提醒只使用来源给出的安全标题与摘要，隐藏事件只显示通用“纪念日提醒”。打开或刷新才会出现；当前没有后台或系统通知通道。', 'Shows only minimal reminders: F diary review due metadata and separately authorized date/anniversary reminders. Diary bodies are never copied; date reminders use only the safe source title/summary, and hidden events show only the generic “Anniversary reminder” text. It appears only after opening/refreshing; there is no background or desktop notification channel.')),
          reminders.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('暂无本地提醒。', 'No local reminders right now.')) : null,
          ...reminders.map((reminder) => {
            const count = Array.isArray(reminder.sourceRefs) ? reminder.sourceRefs.length : 1;
            const isDateReminder = reminder.kind === 'date-reminder'
              || (Array.isArray(reminder.sourceRefs) && reminder.sourceRefs.some((ref) => ref?.kind === 'dates-occasion'));
            return h('article', { className: 'soulheart-source-card', key: reminder.id },
              h('p', { className: 'soulheart-source-copy' }, isDateReminder
                ? (reminder.title || L('纪念日提醒', 'Anniversary reminder'))
                : (count > 1
                  ? L(`有 ${count} 条日记回顾到期`, `${count} diary reviews are due`)
                  : L('有一条日记回顾到期', 'A diary review is due'))),
              isDateReminder && reminder.summary ? h('p', { className: 'soulheart-source-footnote' }, reminder.summary) : null,
              h('p', { className: 'soulheart-source-footnote' }, `${formatDateTime(reminder.storedAtUtcMs || reminder.dueAtUtcMs, lang)} · ${outcomeLabels[reminder.status] || reminder.status}`),
              h('div', { className: 'soulheart-actions' },
                isDateReminder
                  ? h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: openDates }, L('打开纪念日（重新核验）', 'Open anniversaries (revalidate)'))
                  : h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: openDiary }, L('打开 F 日记（重新核验）', 'Open F diary (revalidate)')),
                h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => dismiss(reminder.id, isDateReminder) }, L('关闭这条提醒', 'Dismiss this reminder'))));
          })),
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('主动沟通设置（预览后确认）', 'Proactive settings (preview then confirm)')),
          h('p', { className: 'soulheart-source-copy' }, L('使用一句自然语言或下方表单生成同一份预览；不会调用模型。未确认前不写盘、不授权。', 'A sentence or the form below produces the same preview; no model is involved. Nothing is written or authorized until you confirm.')),
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-g-text' }, L('一句话规则（可选；不懂时请改用表单）', 'One-sentence rule (optional; use the form when unclear)')),
          h('textarea', { id: 'soulheart-g-text', className: 'soulheart-input', rows: 2, value: draft.text, placeholder: L('例如：只在白天提醒我回顾日记，每天最多一次。', 'e.g. Only during the day remind me of diary reviews, at most once a day.'), onChange: (e) => setDraft({ ...draft, text: e.target.value }) }),
          h('div', { className: 'soulheart-diary-grid' },
            field('soulheart-g-tz', L('时区', 'Time zone'), draft.timeZone, (value) => setDraft({ ...draft, timeZone: value })),
            selectField('soulheart-g-quiet-mode', L('静默模式', 'Quiet mode'), draft.quietMode, (value) => setDraft({ ...draft, quietMode: value }), [
              { value: 'none', label: L('不设静默', 'None') }, { value: 'absolute', label: L('绝对静默', 'Absolute') },
              { value: 'conditional', label: L('条件静默', 'Conditional') }, { value: 'flexible', label: L('柔性静默', 'Flexible') },
            ]),
            field('soulheart-g-quiet-windows', L('静默时段（逗号分隔，如 20:00-08:00）', 'Quiet windows (comma-separated, e.g. 20:00-08:00)'), draft.quietWindows, (value) => setDraft({ ...draft, quietWindows: value })),
            field('soulheart-g-quiet-exceptions', L('条件/柔性例外类别', 'Conditional/flexible exceptions'), draft.quietExceptions, (value) => setDraft({ ...draft, quietExceptions: value })),
            field('soulheart-g-daily', L('每日上限（留空=不限；0=禁止）', 'Daily cap (blank=unlimited; 0=block)'), draft.daily, (value) => setDraft({ ...draft, daily: value }), 'text'),
            field('soulheart-g-weekly', L('每周上限（留空=不限）', 'Weekly cap (blank=unlimited)'), draft.weekly, (value) => setDraft({ ...draft, weekly: value }), 'text'),
            field('soulheart-g-min-interval', L('最短间隔（分钟）', 'Minimum interval (minutes)'), draft.minIntervalMinutes, (value) => setDraft({ ...draft, minIntervalMinutes: value }), 'number'),
            selectField('soulheart-g-pace', L('沟通节奏', 'Pace mode'), draft.paceMode, (value) => setDraft({ ...draft, paceMode: value }), [
              { value: 'fixed', label: L('固定', 'Fixed') }, { value: 'dynamic', label: L('动态', 'Dynamic') },
              { value: 'delegated', label: L('委托判断（无模型时不可用）', 'Delegated (unavailable without model)') }, { value: 'unlimited', label: L('不设日常上限', 'Unlimited') },
            ]),
            selectField('soulheart-g-defer', L('静默/限额命中时', 'When quiet/limit applies'), draft.defer, (value) => setDraft({ ...draft, defer: value }), [
              { value: 'delay', label: L('延后', 'Delay') }, { value: 'drop', label: L('丢弃', 'Drop') },
            ]),
            field('soulheart-g-due-window', L('到期窗口（分钟）', 'Due window (minutes)'), draft.dueWindowMinutes, (value) => setDraft({ ...draft, dueWindowMinutes: value }), 'number')),
          h('label', null, h('input', { type: 'checkbox', checked: draft.sourceTimedReview, onChange: (e) => setDraft({ ...draft, sourceTimedReview: e.target.checked }) }), L('读取 F 已确认的定时回顾元数据（不读正文）', 'Use F confirmed timed-review metadata (no body)')),
          h('label', null, h('input', { type: 'checkbox', id: 'g-source-dates', checked: draft.sourceDates, onChange: (e) => setDraft({ ...draft, sourceDates: e.target.checked }) }), t('g.sourceDates')),
          h('label', null, h('input', { type: 'checkbox', checked: draft.includeExisting, onChange: (e) => setDraft({ ...draft, includeExisting: e.target.checked }) }), L('包含启用前已存在的预约（默认不补发旧预约）', 'Include appointments that existed before enabling (default: no backfill)')),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: previewPolicy }, L('预览 G 设置（不启用）', 'Preview G settings (does not enable)'))),
          preview ? h('div', null,
            h('p', { className: 'soulheart-source-copy' }, preview.preview.summary),
            h('p', { className: 'soulheart-source-footnote' }, `${preview.preview.scope.workspaceId} / ${preview.preview.scope.sessionId} · ${preview.preview.scope.contextAudience} · ${preview.preview.externalDelivery === false ? L('不外部投递', 'no external delivery') : ''} · ${preview.preview.includesExistingTimedReviews ? L('包含旧预约', 'includes existing') : L('不包含旧预约', 'excludes existing')}`),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: applyPolicy }, L('确认启用 / 更新 G', 'Confirm enable / update G')),
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setPreview(null); setNotice(''); } }, L('拒绝（丢弃预览）', 'Reject (discard preview)')))) : null),
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('合成事件预览（仅测试/预览）', 'Synthetic candidate preview (test/preview only)')),
          h('p', { className: 'soulheart-source-copy' }, L('使用一条合成候选验证授权、静默、上限与决策结果；不记录真实意愿，不写入提醒，不发送。无模型时委托判断显示不可用，不记作主动安静。', 'Uses a synthetic candidate to check authorization, quiet, limits and decision outcomes. It is not real volition, writes no reminder and sends nothing. Without a model, delegated decisions show unavailable rather than voluntary quiet.')),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: syntheticPreview }, L('预览一条合成事件', 'Preview a synthetic candidate'))),
          synthetic ? h('p', { className: 'soulheart-source-copy', role: 'status' }, `${L('合成结果', 'Synthetic result')}: ${(synthetic.decisions || []).map((item) => `${item.outcome} · ${item.reason}`).join(' / ') || '—'} · ${L('未写入/未发送', 'not written / not sent')}`) : null),
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('最近结果与原因', 'Recent results and reasons')),
          events.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('暂无结果记录。', 'No results recorded yet.')) : null,
          ...events.map((item, index) => h('p', { key: `${item.atUtcMs}-${index}`, className: 'soulheart-source-footnote' },
            `${formatDateTime(item.atUtcMs, lang)} · ${outcomeLabels[item.outcome] || item.outcome || '—'} · ${item.reason || '—'}${Number.isFinite(item.retryAtUtcMs) ? ' · ' + L('下次可重试 ', 'next retry ') + formatDateTime(item.retryAtUtcMs, lang) : ''}`)),
          view?.summary ? h('p', { className: 'soulheart-source-footnote' }, view.summary) : null));
    }

    function JKnowledgePanel({ t, lang, call, data, onRefresh }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const jctx = data?.diaryContext ?? null;
      const fields = () => jctx?.workspaceId && jctx?.sessionId
        ? { workspaceId: jctx.workspaceId, sessionId: jctx.sessionId, contextAudience: 'owner' } : null;
      const noScope = L('当前没有可信的 Host 工作区作用域。', 'No trusted Host workspace scope is available.');
      const [view, setView] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [importPath, setImportPath] = React.useState('');
      const [domainId, setDomainId] = React.useState('default');
      const [visibility, setVisibility] = React.useState('private');
      const [importPreview, setImportPreview] = React.useState(null);
      const [query, setQuery] = React.useState('');
      const [results, setResults] = React.useState([]);
      const [detail, setDetail] = React.useState(null);
      const [claim, setClaim] = React.useState('');
      const [verdict, setVerdict] = React.useState(null);
      const [topic, setTopic] = React.useState('');
      const [learnQuery, setLearnQuery] = React.useState('');
      const [learningPreview, setLearningPreview] = React.useState(null);
      const [directions, setDirections] = React.useState([]);
      const [notes, setNotes] = React.useState([]);
      const [grants, setGrants] = React.useState([]);
      const [legacyRefs, setLegacyRefs] = React.useState(null);
      const [proposals, setProposals] = React.useState([]);
      const [proposalHistory, setProposalHistory] = React.useState([]);
      const [adjustingProposal, setAdjustingProposal] = React.useState(null);
      const [legacyShown, setLegacyShown] = React.useState(20);
      const scopeReady = Boolean(fields());
      async function load() {
        const scope = fields(); if (!scope) { setView(null); return; }
        const v = await call('j.view', scope); setView(v ?? null); if (!v?.ok) setError(v?.code || 'j-view-failed');
        const d = await call('j.learningList', scope); if (d?.ok) setDirections(d.items ?? []);
        const n = await call('j.learningNotes', scope); if (n?.ok) setNotes(n.items ?? []);
        const g = await call('j.grants', scope); if (g?.ok) setGrants((g.items ?? []).filter((x) => x.active));
        const legacy = await call('j.legacyReferences', scope); setLegacyRefs(legacy ?? null);
        const pr = await call('j.learningProposals', { ...scope, status: 'pending' }); if (pr?.ok) setProposals(pr.items ?? []);
        const prh = await call('j.learningProposals', scope); if (prh?.ok) setProposalHistory((prh.items ?? []).filter((x) => x.status !== 'pending'));
        if (typeof onRefresh === 'function') onRefresh();
      }
      React.useEffect(() => { void load(); }, [jctx?.workspaceId, jctx?.sessionId]);
      async function run(task) {
        if (busy) return; setBusy(true); setError(''); setNotice('');
        try { const scope = fields(); if (!scope) { setError(noScope); return; } await task(scope); }
        catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function previewImport() { await run(async (scope) => {
        const r = await call('j.importPreview', { ...scope, path: importPath.trim(), domainId: domainId.trim() || 'default', visibility });
        setImportPreview(r ?? null); if (!r?.ok) setError(r?.code || 'j-import-preview-failed');
      }); }
      async function applyImport() { await run(async (scope) => {
        const r = await call('j.importApply', { ...scope, previewId: importPreview?.previewId, confirmationToken: importPreview?.confirmationToken, confirm: true });
        if (!r?.ok) { setError(r?.code || 'j-import-apply-failed'); return; }
        setImportPreview(null); setNotice(L('已导入当前工作区的 J 副本；原文件未改动。', 'Imported a J copy for this workspace; the source file is untouched.'));
        await load();
      }); }
      async function doSearch() { await run(async (scope) => {
        const r = await call('j.search', { ...scope, query, domainId: domainId.trim() || undefined });
        if (!r?.ok) { setError(r?.code || 'j-search-failed'); return; } setResults(r.items ?? []);
      }); }
      async function openDetail(sectionId) { await run(async (scope) => {
        const r = await call('j.get', { ...scope, sectionId }); if (!r?.ok) { setError(r?.code || 'j-get-failed'); return; } setDetail(r);
      }); }
      async function doVerify() { await run(async (scope) => {
        const r = await call('j.verify', { ...scope, claim }); setVerdict(r ?? null); if (!r?.ok) setError(r?.code || 'j-verify-failed');
      }); }
      async function previewLearning() { await run(async (scope) => {
        const r = await call('j.learningPreview', { ...scope, topic, query: learnQuery || topic, domainIds: domainId.trim() ? [domainId.trim()] : [], dailyLimit: 1, cooldownMs: 86400000 });
        setLearningPreview(r ?? null); if (!r?.ok) setError(r?.code || 'j-learning-preview-failed');
      }); }
      async function applyLearning() { await run(async (scope) => {
        const r = await call('j.learningApply', { ...scope, previewId: learningPreview?.previewId, confirmationToken: learningPreview?.confirmationToken, confirm: true });
        if (!r?.ok) { setError(r?.code || 'j-learning-apply-failed'); return; }
        setLearningPreview(null); setTopic(''); setLearnQuery(''); setNotice(L('学习方向已确认。A 心跳只会提供机会；也可手动运行。', 'Learning direction confirmed. A heartbeat only provides an opportunity; you can also run manually.'));
        await load();
      }); }
      async function learningAction(directionId, action) { await run(async (scope) => {
        let r;
        if (action === 'run') r = await call('j.learningRun', { ...scope, directionId });
        else if (action === 'pause') r = await call('j.learningStatus', { ...scope, directionId, status: 'paused' });
        else if (action === 'resume') r = await call('j.learningStatus', { ...scope, directionId, status: 'active' });
        if (!r?.ok) { setError(r?.code || 'j-learning-action-failed'); return; }
        if (action === 'run') setNotice(r.status === 'completed' ? L('已记录实际步骤；未配置模型时不会声称已经理解。', 'Actual steps recorded; no understanding is claimed without a model.') : L(`未完成：${r.status}${r.reason ? ' · ' + r.reason : ''}`, `Not completed: ${r.status}${r.reason ? ' · ' + r.reason : ''}`));
        await load();
      }); }
      async function noteStage(noteId, stage) { await run(async (scope) => { const r = await call('j.learningStage', { ...scope, noteId, stage }); if (!r?.ok) setError(r?.code || 'j-learning-stage-failed'); await load(); }); }
      async function retractNote(noteId) { await run(async (scope) => { const r = await call('j.learningRetract', { ...scope, noteId }); if (!r?.ok) setError(r?.code || 'j-learning-retract-failed'); await load(); }); }
      async function allowSession() { await run(async (scope) => { const r = await call('j.grantSession', { ...scope, actions: ['list', 'search', 'read', 'verify'] }); if (!r?.ok) { setError(r?.code || 'j-grant-failed'); return; } setNotice(L('已授予本 DSH 会话显式只读查询 J 的权限；未授予写权限。', 'This DSH session may now explicitly query J; no write grant was given.')); await load(); }); }
      async function revokeGrant(grantId) { await run(async (scope) => { const r = await call('j.revokeGrant', { ...scope, grantId }); if (!r?.ok) setError(r?.code || 'j-grant-revoke-failed'); else setNotice(L('授权已撤回；该会话的后续 J 查询不再被允许，引用其来源的笔记会显示失效。', 'Grant revoked; later J queries from that session are no longer allowed, and notes citing its sources show invalidated.')); await load(); }); }
      async function allowPropose() { await run(async (scope) => { const r = await call('j.grantSession', { ...scope, actions: ['propose-learning'], purposes: ['*'] }); if (!r?.ok) { setError(r?.code || 'j-learning-proposal-grant-failed'); return; } setNotice(L('已允许本会话 Agent 提交学习方向提案；未经你确认不会创建方向、运行学习或触发模型。', 'This session may now submit learning-direction proposals; nothing becomes active, runs or calls a model until you approve.')); await load(); }); }
      async function approveProposal(proposalId) { await run(async (scope) => { const r = await call('j.learningProposalApprove', { ...scope, proposalId }); if (!r?.ok) { setError(r?.code || 'j-learning-proposal-approve-failed'); return; } setAdjustingProposal(null); setNotice(L('提案已确认，学习方向已启用；仍不会自动调用模型或发送消息。', 'Proposal approved and the direction enabled; no model call or message is triggered.')); await load(); }); }
      async function rejectProposal(proposalId) { await run(async (scope) => { const r = await call('j.learningProposalReject', { ...scope, proposalId, reason: 'owner-rejected' }); if (!r?.ok) { setError(r?.code || 'j-learning-proposal-reject-failed'); return; } setAdjustingProposal(null); setNotice(L('提案已拒绝；同一提案不会再次提示。', 'Proposal rejected; the same proposal will not ask again.')); await load(); }); }
      function beginAdjustProposal(p) { setAdjustingProposal({ id: p.id, topic: p.topic || '', query: p.query || '', domainIds: (p.domainIds ?? []).join(', '), dailyLimit: String(p.dailyLimit ?? 1), cooldownMs: String(p.cooldownMs ?? 86400000), maxSourcesPerRun: String(p.maxSourcesPerRun ?? 3) }); setNotice(L('正在调整原提案；确认后仍通过该提案批准，未确认前保持 pending。', 'Adjusting the original proposal; confirming still approves that same proposal and leaves it pending until then.')); }
      function setAdjustField(field, value) { setAdjustingProposal((a) => a ? { ...a, [field]: value } : a); }
      async function approveAdjustedProposal() { await run(async (scope) => { const a = adjustingProposal; if (!a) return; const r = await call('j.learningProposalApprove', { ...scope, proposalId: a.id, topic: a.topic.trim(), query: a.query.trim(), domainIds: a.domainIds.split(',').map((x) => x.trim()).filter(Boolean), dailyLimit: Number(a.dailyLimit), cooldownMs: Number(a.cooldownMs), maxSourcesPerRun: Number(a.maxSourcesPerRun) }); if (!r?.ok) { setError(r?.code || 'j-learning-proposal-approve-failed'); return; } setAdjustingProposal(null); setNotice(L('已按调整后的完整配置确认原提案并启用方向；仍不会自动调用模型或发送消息。', 'The original proposal was approved with the full adjusted configuration; no model call or message is triggered.')); await load(); }); }
      async function migrateLegacy(providerId, referenceId) { await run(async (scope) => { const r = await call('j.legacyImport', { ...scope, providerId, referenceId, domainId: domainId.trim() || 'default' }); if (!r?.ok) { setError(r?.code || 'j-legacy-import-failed'); return; } setNotice(r.alreadyMigrated ? L('该旧参考已在 J 中（仅来源副本）。', 'Already in J as a source-only copy.') : L('已迁入 J 的仅来源副本；未导入正文、未继承旧授权。', 'Migrated to J as a source-only copy; no text imported and no old grant inherited.')); await load(); }); }
      const s = view?.summary ?? null;
      const failedLegacyProviders = (legacyRefs?.providers ?? []).filter((p) => p && p.available === false);
      return h('div', null,
        h('h2', { className: 'soulheart-section-title' }, t('tab.j')),
        h('p', { className: 'soulheart-source-copy' }, L('J 是独立的本地知识库：外部资料、版本与核实证据。默认不注入、不联网、不调用付费模型；未导入资料时也能正常使用其他模块。', 'J is an independent local knowledge store for sources, versions and verification evidence. No automatic injection, network or paid model calls; other modules work with no J data.')),
        !scopeReady ? h('p', { className: 'soulheart-source-copy' }, noScope) : null,
        error ? h('p', { className: 'soulheart-source-copy', role: 'alert' }, error) : null,
        notice ? h('p', { className: 'soulheart-source-copy' }, notice) : null,
        h('p', { className: 'soulheart-source-copy' }, s ? L(`资料 ${s.sourceCount} · 段落 ${s.sectionCount} · 知识域 ${s.domainCount} · 有效学习方向 ${s.activeDirections} · 冲突 ${s.conflicts} · 过期保留 ${s.expired} · 最近学习 ${s.lastLearning?.status ?? '无'}`, `Sources ${s.sourceCount} · sections ${s.sectionCount} · domains ${s.domainCount} · active directions ${s.activeDirections} · conflicts ${s.conflicts} · expired retained ${s.expired} · last learning ${s.lastLearning?.status ?? 'none'}`) : L('正在读取 J…', 'Loading J…')),
        h('div', { className: 'soulheart-actions' },
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scopeReady, onClick: allowSession }, L('允许本会话只读查询（list/search/read/verify）', 'Allow this session read-only queries (list/search/read/verify)')),
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scopeReady, onClick: allowPropose }, L('允许本会话提议学习方向（propose-learning）', 'Allow this session to propose learning directions (propose-learning)')),
          h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scopeReady, onClick: () => run(async (scope) => { const r = await call('j.rebuildIndex', scope); if (!r?.ok) setError(r?.code || 'j-rebuild-failed'); else setNotice(L('索引/检索视图已按当前副本重建；未删除资料。', 'Search view rebuilt from current copies; no source was deleted.')); await load(); }) }, L('重建检索视图', 'Rebuild search view'))),
        grants.length > 0 ? h('div', { className: 'soulheart-list-card' },
          h('h3', { className: 'soulheart-list-title' }, L('当前 J 授权（可撤回）', 'Current J grants (revocable)')),
          grants.map((g) => h('div', { key: g.id, className: 'soulheart-task-row' },
            h('span', { className: 'soulheart-source-copy' }, `${g.subjectId} · ${g.actions.join('/')} · ${g.domainId ?? L('全部域', 'all domains')}`),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => revokeGrant(g.id) }, L('撤回授权', 'Revoke'))))) : null,
        h('div', { className: 'soulheart-list-card' },
          h('h3', { className: 'soulheart-list-title' }, L('导入资料（只看你选择的本地文件或目录）', 'Import a source you choose')),
          h('p', { className: 'soulheart-source-copy' }, L('目录含 manifest.json；也可直接填单篇 .md 或 .jsonl 路径。先预览，再显式确认；原文件永远不改动。', 'Point at a folder with manifest.json, or a single .md/.jsonl file. Preview first, confirm explicitly; originals are never modified.')),
          h('label', { className: 'soulheart-field-label' }, L('本地路径', 'Local path'), h('input', { className: 'soulheart-input', value: importPath, onChange: (e) => setImportPath(e.target.value), 'aria-label': 'J import path' })),
          h('div', { className: 'soulheart-two-col' },
            h('label', { className: 'soulheart-field-label' }, L('知识域', 'Domain'), h('input', { className: 'soulheart-input', value: domainId, onChange: (e) => setDomainId(e.target.value) })),
            h('label', { className: 'soulheart-field-label' }, L('范围', 'Visibility'), h('select', { className: 'soulheart-input', value: visibility, onChange: (e) => setVisibility(e.target.value) }, ...['private', 'shared', 'public'].map((v) => h('option', { value: v }, v))))),
          h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', className: 'soulheart-button', disabled: busy || !scopeReady || !importPath.trim(), onClick: previewImport }, L('预览导入', 'Preview import'))),
          importPreview?.ok ? h('div', null,
            h('p', { className: 'soulheart-source-copy' }, L(`预览（未写入）：新增 ${importPreview.counts.new} · 更新 ${importPreview.counts.update} · 重复 ${importPreview.counts.duplicate} · 冲突 ${importPreview.counts.conflict} · 跳过 ${importPreview.counts.skip} · 错误 ${importPreview.counts.error}`, `Preview (no writes): new ${importPreview.counts.new} · update ${importPreview.counts.update} · duplicate ${importPreview.counts.duplicate} · conflict ${importPreview.counts.conflict} · skip ${importPreview.counts.skip} · error ${importPreview.counts.error}`)),
            importPreview.actions?.slice(0, 20).map((a, i) => h('p', { className: 'soulheart-source-copy', key: `${a.sourceKey}-${a.version}-${i}` }, `${a.action} · ${a.title} · ${a.version} · ${a.sections} sections`)),
            h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: applyImport }, L('确认导入 J 副本', 'Confirm J copy import')))
          ) : null
        ),
        h('div', { className: 'soulheart-list-card' },
          h('h3', { className: 'soulheart-list-title' }, L('显式搜索与原文', 'Explicit search and source text')),
          h('div', { className: 'soulheart-actions' },
            h('input', { className: 'soulheart-input', value: query, onChange: (e) => setQuery(e.target.value), placeholder: L('查询（只返回少量带来源片段）', 'Query (few sourced snippets)'), 'aria-label': 'J search query' }),
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy || !query.trim(), onClick: doSearch }, L('搜索', 'Search'))),
          results.map((item) => h('div', { key: item.sectionId, className: 'soulheart-task-row' },
            h('div', { className: 'soulheart-task-head' }, h('span', { className: 'soulheart-task-name' }, `${item.title} · ${item.version ?? ''}`), h('span', { className: 'soulheart-pill' }, item.locator)),
            h('p', { className: 'soulheart-source-copy' }, item.snippet),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => openDetail(item.sectionId) }, L('读授权原文', 'Read full authorized text')))),
          detail?.ok ? h('div', { className: 'soulheart-list-card' }, h('h3', { className: 'soulheart-list-title' }, `${detail.title} · ${detail.version ?? ''} · ${detail.locator}`), h('pre', { className: 'soulheart-source-copy' }, detail.text)) : null
        ),
        h('div', { className: 'soulheart-list-card' },
          h('h3', { className: 'soulheart-list-title' }, L('核实说法（不是最终判断）', 'Verify a claim (not the final judgment)')),
          h('div', { className: 'soulheart-actions' }, h('input', { className: 'soulheart-input', value: claim, onChange: (e) => setClaim(e.target.value), 'aria-label': 'J verify claim' }),
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy || !claim.trim(), onClick: doVerify }, L('看证据覆盖', 'Check evidence'))),
          verdict?.ok ? h('div', null,
            h('p', { className: 'soulheart-source-copy' }, `coverage: ${verdict.coverage} · ${verdict.reason} · ${L('仅关键词命中不算覆盖', 'keyword-only is not coverage')}`),
            verdict.evidence?.map((e, i) => h('p', { className: 'soulheart-source-copy', key: `${e.sectionId}-${i}` }, `${e.relation} · ${e.title} · ${e.version ?? ''} · ${e.locator} · ${e.validity?.state}${e.quote ? ' — ' + e.quote : ''}`))) : null
        ),
        h('div', { className: 'soulheart-list-card' },
          h('h3', { className: 'soulheart-list-title' }, L('学习方向（预览 → 确认；A 只提供机会）', 'Learning directions (preview → confirm; A only provides opportunities)')),
          h('p', { className: 'soulheart-source-copy' }, L('默认仅本地选题和查阅；模型增强需要单独确认与硬预算，当前宿主没有接入生产模型。', 'Local selection and reading by default; model augmentation needs separate confirmation and a hard budget. No production model is connected in this host.')),
          h('div', { className: 'soulheart-two-col' },
            h('label', { className: 'soulheart-field-label' }, L('想了解什么', 'Topic'), h('input', { className: 'soulheart-input', value: topic, 'aria-label': 'J learning topic', onChange: (e) => setTopic(e.target.value) })),
            h('label', { className: 'soulheart-field-label' }, L('搜索词（可空）', 'Query (optional)'), h('input', { className: 'soulheart-input', value: learnQuery, 'aria-label': 'J learning query', onChange: (e) => setLearnQuery(e.target.value) }))),
          h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scopeReady || !topic.trim(), onClick: previewLearning }, L('预览学习方向', 'Preview direction'))),
          learningPreview?.ok ? h('div', null, h('p', { className: 'soulheart-source-copy' }, L(`预览：${learningPreview.direction.topic} · 每日 ${learningPreview.direction.dailyLimit} 次 · 冷却 ${learningPreview.direction.cooldownMs} ms · 最多 ${learningPreview.direction.maxSourcesPerRun} 来源`, `Preview: ${learningPreview.direction.topic} · daily ${learningPreview.direction.dailyLimit} · cooldown ${learningPreview.direction.cooldownMs} ms · up to ${learningPreview.direction.maxSourcesPerRun} sources`)),
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: applyLearning }, L('确认并启用方向', 'Confirm and enable direction'))) : null,
          directions.map((d) => h('div', { key: d.id, className: 'soulheart-task-row' },
            h('div', { className: 'soulheart-task-head' }, h('span', { className: 'soulheart-task-name' }, d.topic), h('span', { className: 'soulheart-pill' }, d.status)),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', disabled: busy || d.status !== 'active', onClick: () => learningAction(d.id, 'run') }, L('手动学习一次', 'Run once manually')),
              d.status === 'active' ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => learningAction(d.id, 'pause') }, L('暂停', 'Pause')) : null,
              d.status === 'paused' ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => learningAction(d.id, 'resume') }, L('恢复', 'Resume')) : null)))
        ),
      proposals.length > 0 ? h('div', { className: 'soulheart-list-card' },
        h('h3', { className: 'soulheart-list-title' }, L('Agent 学习提案（待你确认；不自动启用）', 'Agent learning proposals (awaiting your decision; never auto-enabled)')),
        proposals.map((p) => h('div', { key: p.id, className: 'soulheart-task-row' },
          h('div', { className: 'soulheart-task-head' }, h('span', { className: 'soulheart-task-name' }, p.topic), h('span', { className: 'soulheart-pill' }, p.status)),
          h('p', { className: 'soulheart-source-copy' }, `${p.query} · ${p.domainIds?.length ? p.domainIds.join(', ') : L('全部允许域', 'all allowed domains')} · ${L('每日', 'daily')} ${p.dailyLimit} · ${L('冷却', 'cooldown')} ${p.cooldownMs} ms · ${L('每次来源', 'sources/run')} ${p.maxSourcesPerRun} · ${p.proposerId}`),
          p.reason ? h('p', { className: 'soulheart-source-copy' }, p.reason) : null,
          adjustingProposal?.id === p.id ? h('div', null,
            h('p', { className: 'soulheart-source-copy' }, L('正在调整原提案；确认后仍通过该提案批准，未确认前保持 pending。', 'Adjusting the original proposal; confirming still approves that same proposal and leaves it pending until then.')),
            h('label', { className: 'soulheart-field-label' }, L('主题', 'Topic'), h('input', { className: 'soulheart-input', 'aria-label': 'J proposal edit topic', value: adjustingProposal.topic, onChange: (e) => setAdjustField('topic', e.target.value) })),
            h('label', { className: 'soulheart-field-label' }, L('查询', 'Query'), h('input', { className: 'soulheart-input', 'aria-label': 'J proposal edit query', value: adjustingProposal.query, onChange: (e) => setAdjustField('query', e.target.value) })),
            h('label', { className: 'soulheart-field-label' }, L('知识域（逗号分隔）', 'Domains (comma separated)'), h('input', { className: 'soulheart-input', 'aria-label': 'J proposal edit domains', value: adjustingProposal.domainIds, onChange: (e) => setAdjustField('domainIds', e.target.value) })),
            h('div', { className: 'soulheart-two-col' },
              h('label', { className: 'soulheart-field-label' }, L('每日次数', 'Daily limit'), h('input', { type: 'number', min: 1, max: 5, className: 'soulheart-input', 'aria-label': 'J proposal edit daily', value: adjustingProposal.dailyLimit, onChange: (e) => setAdjustField('dailyLimit', e.target.value) })),
              h('label', { className: 'soulheart-field-label' }, L('冷却 ms', 'Cooldown ms'), h('input', { type: 'number', min: 0, className: 'soulheart-input', 'aria-label': 'J proposal edit cooldown', value: adjustingProposal.cooldownMs, onChange: (e) => setAdjustField('cooldownMs', e.target.value) }))),
            h('label', { className: 'soulheart-field-label' }, L('每次最多来源', 'Max sources per run'), h('input', { type: 'number', min: 1, max: 8, className: 'soulheart-input', 'aria-label': 'J proposal edit maxSources', value: adjustingProposal.maxSourcesPerRun, onChange: (e) => setAdjustField('maxSourcesPerRun', e.target.value) })),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: approveAdjustedProposal }, L('确认调整并启用', 'Approve adjusted')),
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setAdjustingProposal(null) }, L('取消调整', 'Cancel adjustment'))))
          : h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => approveProposal(p.id) }, L('确认并启用方向', 'Approve')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => beginAdjustProposal(p) }, L('调整提案', 'Adjust proposal')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => rejectProposal(p.id) }, L('拒绝', 'Reject')))
        ))) : null,
      proposalHistory.length > 0 ? h('div', { className: 'soulheart-list-card' },
        h('h3', { className: 'soulheart-list-title' }, L('已处理的 Agent 学习提案（历史）', 'Handled agent learning proposals (history)')),
        proposalHistory.slice(0, 20).map((p) => h('div', { key: p.id, className: 'soulheart-task-row' },
          h('div', { className: 'soulheart-task-head' }, h('span', { className: 'soulheart-task-name' }, p.topic), h('span', { className: 'soulheart-pill' }, p.status)),
          h('p', { className: 'soulheart-source-copy' }, `${p.query} · ${L('每日', 'daily')} ${p.dailyLimit} · ${L('冷却', 'cooldown')} ${p.cooldownMs} ms · ${L('每次来源', 'sources/run')} ${p.maxSourcesPerRun}${p.reason ? ' · ' + p.reason : ''}`)
        ))) : null,
      h('div', { className: 'soulheart-list-card' },
        h('h3', { className: 'soulheart-list-title' }, L('学习笔记与作者（可查看、纠正、撤回；不自动改 I）', 'Learning notes and authors (view, correct, retract; never auto-edit I)')),
          notes.map((n) => h('div', { key: n.id, className: 'soulheart-task-row' },
            h('div', { className: 'soulheart-task-head' }, h('span', { className: 'soulheart-task-name' }, `${n.title}${n.invalidated ? ' · invalidated' : ''}`), h('span', { className: 'soulheart-pill' }, `${n.kind} · ${n.authorKind} · ${n.status}`)),
            n.content ? h('pre', { className: 'soulheart-source-copy' }, n.content) : h('p', { className: 'soulheart-source-copy' }, n.invalidationReason ?? 'unavailable'),
            n.status === 'active' ? h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => noteStage(n.id, 'contact') }, L('记录接触', 'Record contact')),
        h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => noteStage(n.id, 'understanding') }, L('记录理解（不会自动发生）', 'Record understanding (never automatic)')),
        h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => retractNote(n.id) }, L('撤回', 'Retract'))) : null))),
      h('div', { className: 'soulheart-list-card' },
        h('h3', { className: 'soulheart-list-title' }, L('旧 H 参考（仅来源，未导入正文）', 'Legacy H references (metadata only; no text imported)')),
        failedLegacyProviders.length > 0 ? h('p', { className: 'soulheart-source-copy', role: 'status' },
          L(`部分旧 H 参考提供者不可用：${failedLegacyProviders.map((p) => `${p.label ?? p.id}（${p.code ?? 'unavailable'}）`).join('、')}；正常提供者的条目仍可使用。`,
            `Some legacy H reference providers are unavailable: ${failedLegacyProviders.map((p) => `${p.label ?? p.id} (${p.code ?? 'unavailable'})`).join(', ')}; entries from working providers remain usable.`)) : null,
        !legacyRefs
          ? h('p', { className: 'soulheart-source-copy' }, L('正在读取旧 H 参考…', 'Loading legacy H references…'))
          : !legacyRefs.ok
            ? h('p', { className: 'soulheart-source-copy' }, L('旧 H 参考读取当前不可用；J 本地资料不受影响。', 'Legacy H reference reader unavailable; local J knowledge is unaffected.'))
            : legacyRefs.available
              ? (legacyRefs.items?.length
                ? h('div', null,
                  legacyRefs.items.slice(0, legacyShown).map((r) => h('div', { key: `${r.provider}:${r.id}`, className: 'soulheart-task-row' },
                    h('p', { className: 'soulheart-source-copy' }, `${r.title} · ${r.referenceId ?? r.id} · ${r.locator ?? ''} · ${r.status ?? ''} · ${r.providerLabel ?? r.provider ?? ''}`),
                    r.migratedSourceId
                      ? h('p', { className: 'soulheart-source-copy' }, L('已在 J（仅来源副本，未导入正文）', 'Already in J (source-only copy, no text imported)'))
                      : h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => migrateLegacy(r.provider, r.referenceId ?? r.id) }, L('迁入 J（仅来源）', 'Migrate source-only to J')))),
                  legacyRefs.items.length > legacyShown ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setLegacyShown((n) => n + 20) },
                    L(`显示更多旧参考（剩余 ${legacyRefs.items.length - legacyShown} 条）`, `Show more legacy references (${legacyRefs.items.length - legacyShown} remaining)`)) : null)
                : h('p', { className: 'soulheart-source-copy' }, L('没有旧参考。', 'No legacy references.')))
              : h('p', { className: 'soulheart-source-copy' }, L('旧 H 参考读取当前不可用；J 本地资料不受影响。', 'Legacy H reference reader unavailable; local J knowledge is unaffected.'))
      )
      );
    }

    function HMemoryPanel({ t, lang, call, data, onRefresh }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const hctx = data?.diaryContext ?? null;
      const fields = () => hctx?.workspaceId && hctx?.sessionId
        ? { workspaceId: hctx.workspaceId, sessionId: hctx.sessionId, contextAudience: 'owner' } : null;
      const noScope = L('当前没有可信的 Host 工作区作用域。', 'No trusted Host workspace scope is available.');
      const [view, setView] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [content, setContent] = React.useState('');
      const [kind, setKind] = React.useState('event');
      const [subjectKind, setSubjectKind] = React.useState('user');
      const [originKind, setOriginKind] = React.useState('live');
      const [epistemic, setEpistemic] = React.useState('user_stated');
      const [subject, setSubject] = React.useState('');
      const [audience, setAudience] = React.useState('owner');
      const [query, setQuery] = React.useState('');
      const [results, setResults] = React.useState(null);
      const [detail, setDetail] = React.useState(null);
      const [correction, setCorrection] = React.useState('');
      const [delPreview, setDelPreview] = React.useState(null);
      const [purgeCopies, setPurgeCopies] = React.useState(false);
      const [restorePackage, setRestorePackage] = React.useState(null);
      const [restorePreview, setRestorePreview] = React.useState(null);
      const [legacyRaw, setLegacyRaw] = React.useState('');
      const [legacySourceId, setLegacySourceId] = React.useState('dsh-memory-engine');
      const [legacyPreview, setLegacyPreview] = React.useState(null);
      const [legacySelected, setLegacySelected] = React.useState([]);
      const [legacyBatches, setLegacyBatches] = React.useState([]);
      const [legacyUndo, setLegacyUndo] = React.useState(null);
      async function load() {
        setLoading(true); setError('');
        try {
          const scope = fields(); if (!scope) { setView(null); setError(noScope); return; }
          const result = await call('h.view', scope);
          setView(result ?? null);
          if (!result?.ok) setError(result?.code || 'h-view-failed');
          const batches = await call('h.legacyBatches', scope);
          if (batches?.ok) setLegacyBatches(batches.items ?? []);
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setLoading(false); }
      }
      React.useEffect(() => { void load(); }, [hctx?.workspaceId, hctx?.sessionId]);
      async function run(task) {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try { await task(); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function addCandidate() {
        await run(async () => {
          const scope = fields(); if (!scope) return;
          const payload = { ...scope, content, kind, subjectKind, originKind, epistemic, subject: subject || undefined,
            audience: audience.split(',').map((x) => x.trim()).filter(Boolean) };
          const result = await call('h.add', payload);
          if (!result?.ok) { setError(result?.code || 'h-add-failed'); return; }
          setContent(''); setNotice(L('已保存为待确认候选；尚未进入当前检索，也未修改 I 或 C。', 'Saved as a candidate; not searchable yet and I/C were not changed.'));
          await load(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function runAction(method, payload, done, reload = true) {
        await run(async () => {
          const scope = fields(); if (!scope) return;
          const result = await call(method, { ...scope, ...payload });
          if (!result?.ok) { setError(result?.code || `${method}-failed`); return; }
          if (done) setNotice(done);
          if (reload) { await load(); if (typeof onRefresh === 'function') onRefresh(); }
          return result;
        });
      }
      async function showDetail(memoryId) {
        await run(async () => {
          const scope = fields(); if (!scope) return;
          const result = await call('h.detail', { ...scope, memoryId });
          if (!result?.ok) { setError(result?.code || 'h-detail-failed'); return; }
          setDetail(result); setCorrection(result.memory.content); setDelPreview(null);
        });
      }
      async function saveCorrection() {
        if (!detail) return;
        await runAction('h.correct', { memoryId: detail.memory.id, content: correction, reason: 'user-corrected' },
          L('已保存新版本，旧版本仍保留。', 'New version saved; the old version remains.'), false);
        const refreshed = await call('h.detail', { ...fields(), memoryId: detail.memory.id });
        if (refreshed?.ok) { setDetail(refreshed); setCorrection(refreshed.memory.content); }
        await load();
      }
      async function search() {
        await run(async () => {
          const scope = fields(); if (!scope) return;
          const result = await call('h.search', { ...scope, query, limit: 20 });
          if (!result?.ok) { setError(result?.code || 'h-search-failed'); return; }
          setResults(result);
        });
      }
      async function exportData() {
        await run(async () => {
          const scope = fields(); if (!scope) return;
          const result = await call('h.export', scope);
          if (!result?.ok) { setError(result?.code || 'h-export-failed'); return; }
          if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
            const blob = new Blob([JSON.stringify(result.package, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob); const a = document.createElement('a');
            a.href = url; a.download = 'soulheart-h-memory-export.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
          }
          setNotice(L(`已导出当前工作区 ${result.counts.memories} 条原始记录与历史；不含其他工作区。`, `Exported ${result.counts.memories} records and history for this workspace only.`));
        });
      }
      async function pickRestore(event) {
        const file = event?.target?.files?.[0]; if (!file) return;
        await run(async () => {
          const scope = fields(); if (!scope) return;
          let pkg; try { pkg = JSON.parse(await file.text()); } catch { setError('invalid-export-json'); return; }
          const result = await call('h.importPreview', { ...scope, package: pkg });
          if (!result?.ok) { setError(result?.code || 'h-import-preview-failed'); return; }
          setRestorePackage(pkg); setRestorePreview(result);
          setNotice(L('隔离恢复仅预览；目标必须为空库，授权不会恢复。', 'Isolated restore preview only; destination must be empty and grants are never restored.'));
        });
        if (event?.target) { try { event.target.value = ''; } catch {} }
      }
      async function confirmRestore() {
        await run(async () => {
          const scope = fields(); if (!scope) return;
          const result = await call('h.importApply', { ...scope, package: restorePackage, confirm: true, acknowledgeSnapshotRisk: true });
          if (!result?.ok) { setError(result?.code || 'h-import-apply-failed'); return; }
          setRestorePreview(null); setRestorePackage(null);
          setNotice(L('隔离恢复完成；导入授权保持 inactive。', 'Isolated restore complete; imported grants remain inactive.'));
          await load(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function pickLegacyCopy(event) {
        const file = event?.target?.files?.[0]; if (!file) return;
        await run(async () => {
          const scope = fields(); if (!scope) return;
          const text = await file.text();
          const result = await call('h.legacyPreview', { ...scope, rawText: text, sourceLibraryId: legacySourceId });
          if (!result?.ok) { setError(result?.code || 'h-legacy-preview-failed'); return; }
          setLegacyRaw(text); setLegacyPreview(result);
          setLegacySelected(result.items.filter((x) => x.status === 'new' && x.selectable).map((x) => x.externalId));
          setLegacyUndo(null);
          setNotice(L('副本仅预览，未写入。选择要交给 H 的记录后再次确认。', 'Copy is only previewed, nothing written. Select records for H, then confirm.'));
        });
        if (event?.target) { try { event.target.value = ''; } catch {} }
      }
      function toggleLegacyItem(externalId, checked) {
        setLegacySelected((current) => checked ? [...new Set([...current, externalId])] : current.filter((x) => x !== externalId));
      }
      async function applyLegacySelection() {
        await run(async () => {
          const scope = fields(); if (!scope || !legacyRaw) return;
          if (legacySelected.length === 0) { setError('legacy-selection-empty'); return; }
          const fresh = await call('h.legacyPreview', { ...scope, rawText: legacyRaw, sourceLibraryId: legacySourceId, selectedExternalIds: legacySelected });
          if (!fresh?.ok) { setError(fresh?.code || 'h-legacy-repreview-failed'); return; }
          const result = await call('h.legacyApply', { ...scope, previewId: fresh.previewId, confirmationToken: fresh.confirmationToken, rawText: legacyRaw, confirm: true });
          if (!result?.ok) { setError(result?.code || 'h-legacy-apply-failed'); return; }
          setNotice(L(`已导入 ${result.imported} 条到 H；批次 ${result.batchId}。旧插件与源文件未改。`, `Imported ${result.imported} records into H; batch ${result.batchId}. The old plugin and source file were not changed.`));
          setLegacyPreview(null); setLegacyRaw(''); setLegacySelected([]);
          await load(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function previewUndo(batchId) {
        await run(async () => {
          const scope = fields(); if (!scope) return;
          const result = await call('h.legacyUndoPreview', { ...scope, batchId });
          if (!result?.ok) { setError(result?.code || 'h-legacy-undo-preview-failed'); return; }
          setLegacyUndo(result);
        });
      }
      async function confirmUndo(batchId) {
        await run(async () => {
          const scope = fields(); if (!scope) return;
          if (!legacyUndo || legacyUndo.batchId !== batchId) { setError('undo-preview-required'); return; }
          const result = await call('h.legacyUndoApply', { ...scope, batchId, confirm: true,
            undoPreviewId: legacyUndo.undoPreviewId, undoConfirmationToken: legacyUndo.undoConfirmationToken });
          if (!result?.ok) {
            setError(result?.code || 'h-legacy-undo-failed');
            if (['undo-preview-stale', 'undo-preview-expired', 'undo-preview-used', 'undo-preview-required'].includes(result?.code)) setLegacyUndo(null);
            return;
          }
          setLegacyUndo(null);
          setNotice(L(`已撤销该批 ${result.removedCount} 条；${result.blockedCount} 条因已编辑/被依赖/已归档而保留。`, `Undid ${result.removedCount} records in this batch; ${result.blockedCount} kept because edited/depended/archived.`));
          await load(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      const items = Array.isArray(view?.items) ? view.items : [];
      const counts = view?.summary?.counts ?? null;
      if (!hctx) return h('div', { className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-h', 'aria-labelledby': 'soulheart-tab-button-h' },
        h('h2', { className: 'soulheart-section-title' }, t('tab.h')), h('p', { className: 'soulheart-source-copy' }, noScope));
      const scopeReady = Boolean(fields());
      return h('div', { className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-h', 'aria-labelledby': 'soulheart-tab-button-h' },
        h('div', { className: 'soulheart-section-head' },
          h('h2', { className: 'soulheart-section-title' }, L('H 记忆 · 原生离线管理', 'H memory · native offline manager')),
          h('p', { className: 'soulheart-section-sub' }, L('本地 SQLite；插件版核心。默认不注入、不调用模型、不主动投递；保存候选不会自动修改 I 或 C。', 'Local SQLite; native plugin core. No automatic injection, model call or proactive delivery; a candidate does not change I or C.'))),
        error ? h('p', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, error) : null,
        notice ? h('p', { className: 'soulheart-message soulheart-message-ok', role: 'status' }, notice) : null,
        !scopeReady ? h('p', { className: 'soulheart-source-copy' }, noScope) : null,
        view?.ok ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('当前工作区状态', 'Current workspace status')),
          counts ? h('p', { className: 'soulheart-source-copy' }, `${L('活跃', 'Active')} ${counts.active} · ${L('待确认', 'Candidates')} ${counts.candidate} · ${L('归档', 'Archived')} ${counts.archived} · ${L('锁定', 'Locked')} ${counts.locked}`) : null,
          h('p', { className: 'soulheart-source-footnote' }, `${L('最后变更', 'Last changed')}: ${view.summary?.lastChangedAt || '—'} · ${L('自动注入', 'Auto inject')}: ${L('关闭', 'off')}`),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scopeReady, onClick: () => runAction('h.grantSession', { actions: ['read', 'context'] }, L('已授权本 DSH 会话显式查询 read/context；不会授予写权限，也不会自动注入。', 'This DSH session may now explicitly query read/context only; no write grant and no automatic injection.'), false) }, L('允许本会话显式查询（read/context）', 'Allow this session to query explicitly (read/context)')))) : null,
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('手动添加（候选）', 'Add manually (candidate)')),
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-h-content' }, L('内容', 'Content')),
          h('textarea', { id: 'soulheart-h-content', className: 'soulheart-input', rows: 2, value: content, onChange: (e) => setContent(e.target.value) }),
          h('div', { className: 'soulheart-grid' },
            h('label', { className: 'soulheart-field-label' }, L('类别', 'Kind'), h('select', { className: 'soulheart-input', 'aria-label': 'H kind', value: kind, onChange: (e) => setKind(e.target.value) }, ...['event', 'fact', 'preference', 'state', 'goal', 'rule', 'summary'].map((x) => h('option', { value: x }, x)))),
            h('label', { className: 'soulheart-field-label' }, L('主体类型', 'Subject kind'), h('select', { className: 'soulheart-input', 'aria-label': 'H subject kind', value: subjectKind, onChange: (e) => setSubjectKind(e.target.value) }, ...['user', 'agent', 'shared', 'other'].map((x) => h('option', { value: x }, x)))),
            h('label', { className: 'soulheart-field-label' }, L('来源', 'Origin'), h('select', { className: 'soulheart-input', 'aria-label': 'H origin', value: originKind, onChange: (e) => setOriginKind(e.target.value) }, ...['live', 'simulation', 'dream'].map((x) => h('option', { value: x }, x)))),
            h('label', { className: 'soulheart-field-label' }, L('认知性质', 'Epistemic'), h('select', { className: 'soulheart-input', 'aria-label': 'H epistemic', value: epistemic, onChange: (e) => setEpistemic(e.target.value) }, ...['user_stated', 'observed', 'inferred'].map((x) => h('option', { value: x }, x))))),
          h('div', { className: 'soulheart-grid' },
            h('label', { className: 'soulheart-field-label' }, L('主体 ID（可空）', 'Subject ID (optional)'), h('input', { id: 'soulheart-h-subject', className: 'soulheart-input', value: subject, onChange: (e) => setSubject(e.target.value) })),
            h('label', { className: 'soulheart-field-label' }, L('受众（逗号分隔）', 'Audience (comma separated)'), h('input', { id: 'soulheart-h-audience', className: 'soulheart-input', value: audience, onChange: (e) => setAudience(e.target.value) }))),
          h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', className: 'soulheart-button', disabled: busy || !scopeReady || !content.trim(), onClick: addCandidate }, L('保存为待确认候选', 'Save as candidate')))),
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('显式搜索', 'Explicit search')),
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-h-query' }, L('关键词', 'Query')),
          h('div', { className: 'soulheart-actions' }, h('input', { id: 'soulheart-h-query', className: 'soulheart-input', value: query, onChange: (e) => setQuery(e.target.value) }), h('button', { type: 'button', className: 'soulheart-button', disabled: busy || !scopeReady || !query.trim(), onClick: search }, L('搜索当前工作区', 'Search this workspace'))),
          results?.ok ? h('p', { className: 'soulheart-source-footnote' }, `${L('命中', 'Matches')}: ${results.total ?? results.items?.length ?? 0}`) : null,
          ...(results?.items ?? []).slice(0, 12).map((hit) => h('article', { key: hit.memory?.id, className: 'soulheart-source-card' },
            h('p', { className: 'soulheart-source-copy' }, (hit.memory?.content ?? '').slice(0, 800)),
            h('p', { className: 'soulheart-source-footnote' }, `${hit.memory?.id} · ${hit.memory?.kind} · ${hit.memory?.epistemic} · ${hit.memory?.origin_kind}`)))),
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L(`当前工作区条目（${items.length}）· 默认只显示元数据`, `Workspace entries (${items.length}) · metadata only by default`)),
          items.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('暂无 H 记忆。可以先手动添加一条候选。', 'No H memory yet. Add a candidate manually.')) : null,
          ...items.map((item) => h('article', { key: item.id, className: 'soulheart-source-card' },
            h('p', { className: 'soulheart-source-copy' }, `${item.kind} · ${item.status} · ${item.epistemic} · ${item.subjectKind}/${item.originKind} · ${L('权重', 'weight')} ${item.recallWeight}`),
            h('p', { className: 'soulheart-source-footnote' }, `${item.id}${item.locked ? ' · ' + L('已锁定', 'locked') : ''}`),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => showDetail(item.id) }, L('查看来源/详情', 'View sources/details')),
              item.status === 'candidate' ? h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => runAction('h.confirm', { memoryId: item.id }, L('已确认并进入当前离线检索。', 'Confirmed and now current-searchable.')) }, L('确认', 'Confirm')) : null,
              item.status === 'active' ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runAction('h.archive', { memoryId: item.id, archive: true }, L('已归档；正文与历史仍在。', 'Archived; body and history remain.')) }, L('归档', 'Archive')) : null,
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => run(async () => { const scope = fields(); if (!scope) return; const r = await call('h.deletePreview', { ...scope, memoryId: item.id }); if (!r?.ok) setError(r?.code || 'h-delete-preview-failed'); else { setDelPreview(r); setDetail(null); } }) }, L('删除预览', 'Delete preview'))))),
        detail ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('详情与来源', 'Details and sources')),
          h('p', { className: 'soulheart-source-copy' }, detail.memory?.content ?? ''),
          h('p', { className: 'soulheart-source-footnote' }, `${detail.memory?.id} · ${detail.memory?.status} · ${detail.memory?.epistemic} · ${detail.memory?.origin_kind} · ${L('权重', 'weight')} ${detail.memory?.recall_weight}`),
          ...(detail.evidence ?? []).map((src) => h('p', { key: src.sourceId, className: 'soulheart-source-footnote' }, `${L('来源', 'Source')} ${src.sourceId} · ${src.sourceKind} · ${src.available ? L('可用', 'available') : L('已撤权/清除', 'revoked/purged')}${src.available ? ' · ' + String(src.content ?? '').slice(0, 300) : ''}`)),
          ...(detail.history ?? []).map((v) => h('p', { key: v.versionId, className: 'soulheart-source-footnote' }, `v${v.versionNo} · ${v.reason} · ${v.createdAt} · ${String(v.snapshot?.status ?? '')}`)),
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-h-correction' }, L('纠正内容', 'Correct content')),
          h('textarea', { id: 'soulheart-h-correction', className: 'soulheart-input', rows: 2, value: correction, onChange: (e) => setCorrection(e.target.value) }),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy || !correction.trim() || correction === detail.memory?.content, onClick: saveCorrection }, L('保存纠正（保留旧版本）', 'Save correction (keep old version)')),
            detail.memory?.status === 'active' ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runAction('h.lock', { memoryId: detail.memory.id, locked: !detail.memory.locked }, detail.memory.locked ? L('已解锁。', 'Unlocked.') : L('已锁定；读取无变化。', 'Locked; reads unchanged.')) }, detail.memory.locked ? L('解除锁定', 'Unlock') : L('锁定保护', 'Lock protection')) : null,
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setDetail(null) }, L('关闭详情', 'Close details')))) : null,
        delPreview ? h('section', { className: 'soulheart-source-card', role: 'alertdialog', 'aria-label': L('删除预览', 'Delete preview') },
          h('h3', { className: 'soulheart-source-title' }, L('删除预览（尚未删除）', 'Delete preview (not deleted)')),
          h('p', { className: 'soulheart-source-copy' }, `${L('独占 H 来源', 'Exclusive H sources')} ${delPreview.exclusiveSources?.length ?? 0} · ${L('共享来源', 'Shared sources')} ${delPreview.sharedSources?.length ?? 0} · ${L('原来源不由 H 管理', 'module-owned originals are outside H')}`),
          h('p', { className: 'soulheart-source-footnote' }, delPreview.hint ?? ''),
          h('label', null, h('input', { type: 'checkbox', checked: purgeCopies, onChange: (e) => setPurgeCopies(e.target.checked) }), L('同时清理仅属于 H 的独占来源副本（共享来源保留）', 'Also purge exclusive H source copies (shared sources retained)')),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => run(async () => { const scope = fields(); if (!scope) return; const r = await call('h.delete', { ...scope, memoryId: delPreview.memoryId, confirm: true, purgeSourceCopies: purgeCopies }); if (!r?.ok) { setError(r?.code || 'h-delete-failed'); return; } setDelPreview(null); setDetail(null); setNotice(L('已按确认范围删除；墓碑保留，原来源不动。', 'Deleted within the confirmed scope; tombstone kept and module originals untouched.')); await load(); if (typeof onRefresh === 'function') onRefresh(); }) }, L('明确确认删除 H 记录', 'Explicitly confirm H deletion')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setDelPreview(null) }, L('取消', 'Cancel')))) : null,
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('旧记忆副本导入（dsh-memory-engine）', 'Legacy memory copy import (dsh-memory-engine)')),
          h('p', { className: 'soulheart-source-copy' }, L('只读你选择的 JSON 副本，不扫描聊天文件、不写回旧插件、不停止旧插件。外部 heat/boosts/emotion 只作元数据，不变成 H 权重；原授权不继承。部分副本只称部分导入。', 'Reads only the JSON copy you select; never scans chat files, writes back, or stops the old plugin. External heat/boosts/emotion stay metadata and do not become H weight; old grants are not inherited. A partial copy is called partial import only.')),
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-h-legacy-source' }, L('来源库标识（区分不同旧库）', 'Source library ID (separates different old libraries)')),
          h('input', { id: 'soulheart-h-legacy-source', className: 'soulheart-input', value: legacySourceId, onChange: (e) => setLegacySourceId(e.target.value) }),
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-h-legacy-file' }, L('选择 store.read() 数组或 /api/list 的 JSON 副本', 'Choose a store.read() array or /api/list JSON copy')),
          h('input', { id: 'soulheart-h-legacy-file', type: 'file', accept: 'application/json', onChange: pickLegacyCopy }),
          legacyPreview?.ok ? h('div', null,
            h('p', { className: 'soulheart-source-copy' }, `${L('格式', 'Format')}: ${legacyPreview.format} · ${L('条目', 'Items')} ${legacyPreview.counts.total} · ${L('可导入新条目', 'New importable')} ${legacyPreview.counts.new} · ${L('原样重复', 'Duplicate')} ${legacyPreview.counts.duplicate} · ${L('同 ID 改文', 'Changed')} ${legacyPreview.counts.changed} · ${L('无效', 'Invalid')} ${legacyPreview.counts.invalid}`),
            h('p', { className: 'soulheart-source-footnote' }, `${L('摘要', 'Digest')} ${legacyPreview.fileDigest.slice(0, 16)}… · ${L('外部注入未知：无法观察旧插件自身注入', 'external injection unknown: cannot observe the old plugin’s own injection')}`),
            ...(legacyPreview.items ?? []).filter((x) => x.selectable).slice(0, 40).map((x) => h('label', { key: x.externalId, className: 'soulheart-source-copy' },
              h('input', { type: 'checkbox', checked: legacySelected.includes(x.externalId), onChange: (e) => toggleLegacyItem(x.externalId, e.target.checked) }),
              ` ${x.externalId} · ${x.kind} · ${String(x.text ?? '').slice(0, 80)}${x.suggestions?.length ? ' · ' + L('相似建议（不自动合并）', 'similarity suggestion only') : ''}`)),
            ...(legacyPreview.issues ?? []).filter((x) => x.blocking).slice(0, 8).map((x, i) => h('p', { key: `legacy-issue-${i}`, className: 'soulheart-source-footnote' }, `${x.index ?? 'batch'} · ${x.code} · ${x.externalId ?? ''}`)),
            h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', className: 'soulheart-button', disabled: busy || legacySelected.length === 0, onClick: applyLegacySelection }, L(`确认导入已选 ${legacySelected.length} 条（文件变化将要求重预览）`, `Confirm import of ${legacySelected.length} selected (file change requires re-preview)`)))) : null,
          legacyBatches.length ? h('div', null,
            h('h4', { className: 'soulheart-source-title' }, L('导入批次与撤销预览', 'Import batches and undo preview')),
            ...legacyBatches.slice(0, 6).map((batch) => h('article', { key: batch.id, className: 'soulheart-source-card' },
              h('p', { className: 'soulheart-source-copy' }, `${batch.id} · ${batch.sourceLibraryId} · ${batch.status} · ${L('导入', 'imported')} ${batch.importedCount} · ${L('跳过', 'skipped')} ${batch.skippedCount}`),
              ['applied', 'partially-undone', 'undo-blocked'].includes(batch.status) ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => previewUndo(batch.id) }, L('预览撤销此批', 'Preview undo for this batch')) : null,
              legacyUndo?.batchId === batch.id ? h('div', null,
                h('p', { className: 'soulheart-source-copy' }, `${L('可撤销', 'Removable')} ${legacyUndo.counts.deletable} · ${L('保留需复核', 'Kept for review')} ${legacyUndo.counts.blocked}`),
                ...(legacyUndo.blocked ?? []).slice(0, 5).map((b, i) => h('p', { key: `undo-blocked-${i}`, className: 'soulheart-source-footnote' }, `${b.externalId} · ${b.reason}`)),
                h('button', { type: 'button', className: 'soulheart-button', disabled: busy || legacyUndo.counts.deletable === 0, onClick: () => confirmUndo(batch.id) }, L('确认撤销可逆的部分（保留被修改/被依赖项）', 'Confirm undo of removable part (keep edited/depended items)'))) : null))) : null),
        h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('导出与隔离恢复', 'Export and isolated restore')),
          h('p', { className: 'soulheart-source-copy' }, L('导出只含当前工作区，含版本、来源、加强事件与墓碑。恢复只预览、目标须为空库、导入授权永不激活。', 'Export contains this workspace only, including versions, sources, reinforcement events and tombstones. Restore is preview-only, requires an empty destination and never activates imported grants.')),
          h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scopeReady, onClick: exportData }, L('导出当前工作区 JSON', 'Export workspace JSON'))),
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-h-restore' }, L('选择之前导出的 JSON 进行隔离恢复预览', 'Choose a previous JSON for isolated restore preview')),
          h('input', { id: 'soulheart-h-restore', type: 'file', accept: 'application/json', onChange: pickRestore }),
          restorePreview?.ok ? h('div', null,
            h('p', { className: 'soulheart-source-copy' }, L(`恢复预览：可导入 ${restorePreview.counts.memories} 条、${restorePreview.counts.sources} 个来源；墓碑 ${restorePreview.counts.tombstonedMemories} 条；授权恢复=${restorePreview.authorizationRestored}`, `Restore preview: ${restorePreview.counts.memories} memories, ${restorePreview.counts.sources} sources; ${restorePreview.counts.tombstonedMemories} tombstoned memories; authorization restored=${restorePreview.authorizationRestored}`)),
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: confirmRestore }, L('确认隔离恢复（仅空库；授权不恢复）', 'Confirm isolated restore (empty DB only; grants inactive)'))) : null)));
    }

    function LifePanel({ t, lang, data, call, onRefresh }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const current = data?.autonomousLife ?? null;
      const scope = data?.diaryContext ? { ...data.diaryContext, contextAudience: 'owner' } : null;
      const makeForm = (p) => ({
        learning: Boolean(p?.activities?.learning), review: Boolean(p?.activities?.review),
        diaryDraft: Boolean(p?.activities?.diaryDraft), share: Boolean(p?.activities?.share), dream: Boolean(p?.activities?.dream),
        agentMood: Boolean(p?.context?.agentMood), memorySummary: Boolean(p?.context?.memorySummary), personaSummary: Boolean(p?.context?.personaSummary),
        dailyActivityLimit: String(p?.dailyActivityLimit ?? 2), minIntervalMinutes: String(Math.round((p?.minIntervalMs ?? 0) / 60000)),
        sleepDuring: p?.sleep?.during ?? 'stop', sleepIntervalMinutes: String(Math.round((p?.sleep?.minIntervalMs ?? 120 * 60000) / 60000)),
      });
      const [view, setView] = React.useState(current);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [preview, setPreview] = React.useState(null);
      const [confirmStop, setConfirmStop] = React.useState(false);
      const [wishEditId, setWishEditId] = React.useState(null);
      const [wishText, setWishText] = React.useState('');
      const [form, setForm] = React.useState(() => makeForm(current?.policy));
      React.useEffect(() => { if (data?.autonomousLife) setView(data.autonomousLife); }, [data?.autonomousLife]);
      const routineConfig = data?.routine?.config ?? {};
      const timeZone = view?.policy?.timeZone ?? routineConfig.timeZone ?? 'UTC';
      const routineSchedule = { timeZone, sleepAt: routineConfig.sleepAt ?? view?.policy?.schedule?.sleepAt ?? '23:00', wakeAt: routineConfig.wakeAt ?? view?.policy?.schedule?.wakeAt ?? '07:00' };

      function buildFormPolicy() {
        return {
          mode: 'custom', workspaceId: scope.workspaceId, sessionId: scope.sessionId, contextAudience: 'owner',
          timeZone, schedule: routineSchedule,
          activities: { learning: form.learning, review: form.review, diaryDraft: form.diaryDraft, share: form.share, dream: form.dream },
          context: { agentMood: form.agentMood, memorySummary: form.memorySummary, personaSummary: form.personaSummary },
          dailyActivityLimit: Math.max(0, Math.trunc(Number(form.dailyActivityLimit))),
          minIntervalMs: Math.max(0, Math.round(Number(form.minIntervalMinutes) * 60000)),
          sleep: { during: form.sleepDuring, minIntervalMs: Math.round(Number(form.sleepIntervalMinutes) * 60000) },
        };
      }
      async function run(task) {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try { await task(); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function refresh() {
        if (!scope) return;
        const result = await call('life.view', { scope });
        if (result?.ok) setView(result); else setError(result?.code || 'life-view-failed');
      }
      async function askPreview(payload) {
        if (!scope) return;
        await run(async () => {
          const result = await call('life.policyPreview', { scope, ...payload });
          if (!result?.ok) { setError(result?.code || 'life-preview-failed'); return; }
          setPreview(result);
          if (result.preview?.policy) setForm(makeForm(result.preview.policy));
          setNotice(L('只是预览：未授权、未启用、未写入。', 'Preview only: not authorized, enabled or written.'));
        });
      }
      async function parseWishText() {
        if (!scope) return;
        await run(async () => {
          const result = await call('life.wishTextPreview', { scope, text: wishText });
          if (!result?.ok) { setError(result?.code || 'life-wish-text-preview-failed'); return; }
          setPreview(result);
          if (result.preview?.policy) setForm(makeForm(result.preview.policy));
          setNotice(L('这是本机关键词解读，不是模型理解；只是预览，未启用。', 'This is a local keyword reading, not model understanding; preview only, nothing enabled.'));
        });
      }
      async function applyPreview() {
        if (!preview || !scope) return;
        await run(async () => {
          const result = await call('life.policyApply', { scope, previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true });
          if (!result?.ok) { setError(result?.code || 'life-apply-failed'); return; }
          setPreview(null); setNotice(L('自主生活规则已按此次确认启用。', 'Life policy enabled by this confirmation.'));
          await refresh(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function cancelPreview() {
        if (!preview || !scope) return;
        await run(async () => {
          const result = await call('life.previewCancel', { scope, previewId: preview.previewId });
          if (!result?.ok) { setError(result?.code || 'life-preview-cancel-failed'); return; }
          setPreview(null); setNotice(L('预览已取消；没有启用。', 'Preview cancelled; nothing enabled.'));
        });
      }
      async function action(name, payload = {}) {
        if (!scope) return;
        await run(async () => {
          const result = await call(`life.${name}`, { scope, ...payload, confirm: true });
          if (!result?.ok) { setError(result?.code || `life-${name}-failed`); return; }
          if (result.view) setView(result.view);
          setConfirmStop(false); setNotice(L('已更新。', 'Updated.'));
          await refresh(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function decideWish(wishId, decision, modifications) {
        if (!scope) return;
        await run(async () => {
          const result = await call('life.wishDecide', { scope, wishId, decision, modifications, confirm: decision === 'approve' });
          if (!result?.ok) { setError(result?.code || 'life-wish-decision-failed'); return; }
          setWishEditId(null); setNotice(L('提案已处理。', 'Proposal handled.'));
          if (result.view) setView(result.view);
          await refresh(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function confirmDraft(draftId) {
        if (!scope) return;
        await run(async () => {
          const result = await call('life.confirmDraft', { scope, draftId, confirm: true });
          if (!result?.ok) { setError(result?.code || 'life-confirm-draft-failed'); return; }
          setNotice(L('草稿已确认并写入 F 日记。', 'Draft confirmed and written to F diary.'));
          await refresh(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function cancelDraft(draftId) {
        if (!scope) return;
        await run(async () => {
          const result = await call('life.cancelDraft', { scope, draftId });
          if (!result?.ok) { setError(result?.code || 'life-cancel-draft-failed'); return; }
          setNotice(L('草稿已取消；F 日记未写入。', 'Draft cancelled; F diary untouched.'));
          await refresh(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      const phase = view?.phase || 'off';
      const phaseText = DICTIONARY[lang] && Object.prototype.hasOwnProperty.call(DICTIONARY[lang], `autonomy.phase.${phase}`) ? t(`autonomy.phase.${phase}`) : phase;
      const check = (id, label, checked, onChange) => h('label', { className: 'soulheart-source-copy' },
        h('input', { id, type: 'checkbox', checked: Boolean(checked), disabled: busy, onChange }) , ' ', label);
      const number = (id, label, value, setter, min, max) => h('div', { key: id },
        h('label', { className: 'soulheart-field-label', htmlFor: id }, label),
        h('input', { id, type: 'number', className: 'soulheart-input', min, max, value, disabled: busy, onChange: (e) => setter(e.target.value) }));
      const presets = [
        ['manual', L('手动', 'Manual'), L('不自动行动，保留手动能力', 'No automatic action; manual abilities remain')],
        ['quiet-companion', L('安静陪伴', 'Quiet companion'), L('回顾与日记草稿，预算更少', 'Review and diary draft, lower budget')],
        ['explore', L('自主探索', 'Explore'), L('本地学习、回顾、草稿、分享与梦境', 'Local learning, review, draft, share and dream')],
      ];
      const pendingWishes = (view?.wishes || []).filter((wish) => wish.status === 'pending');
      const activeDrafts = (view?.drafts || []).filter((draft) => draft.status === 'draft');
      return h('div', { className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-life', 'aria-labelledby': 'soulheart-tab-button-life' },
        h('h2', { className: 'soulheart-section-title' }, t('life.title')),
        h('p', { className: 'soulheart-section-sub' }, t('life.subtitle')),
        error ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'soulheart-message soulheart-message-ok', role: 'status' }, notice) : null,
        !scope ? h('p', { className: 'soulheart-source-copy' }, L('没有可信的工作区/会话，无法预览自主生活规则。', 'No trusted workspace/session; life rules cannot be previewed.')) : null,
        !view ? h('p', { className: 'soulheart-source-copy' }, L('正在读取自主生活状态…', 'Loading autonomous life state…')) : h('section', { className: 'soulheart-source-card' },
          h('p', { className: 'soulheart-source-copy' }, `${L('阶段', 'Phase')}: ${phaseText} · ${L('模式', 'Mode')}: ${view.policy?.mode ?? L('未启用', 'off')} · ${L('授权版本', 'auth version')} ${view.authorization?.version ?? 0}`),
          h('p', { className: 'soulheart-source-copy' }, `${L('今日活动', 'Activities today')}: ${view.budget?.activities ?? 0}/${view.policy?.dailyActivityLimit ?? 0} · ${L('模型路径', 'Model path')}: ${L('不可用（缺少可靠费用预算）', 'unavailable (no reliable cost budget)')}`),
          h('p', { className: 'soulheart-source-copy' }, `${L('下次机会', 'Next opportunity')}: ${L('由 A 心跳提供，未知', 'chosen by A heartbeat; unknown')} · ${L('待分享候选', 'pending shares')} ${view.pendingShares?.length ?? 0} · ${L('待确认草稿', 'drafts')} ${activeDrafts.length}`),
          view.lastActivity ? h('p', { className: 'soulheart-source-copy' }, `${L('最近活动', 'Latest activity')}: ${view.lastActivity.kind} · ${view.lastActivity.outcome} · ${view.lastActivity.reason || ''}`) : null,
          h('p', { className: 'soulheart-source-copy' }, L('此卡片/页面未显示时不会自动启用；显示也不等于授权。', 'Hidden cards do not enable anything; showing this page is not authorization.')),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => run(refresh) }, L('重新读取', 'Refresh')),
            phase === 'paused' ? h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => action('resume') }, L('恢复自主生活', 'Resume life')) : null,
            phase === 'active' ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => action('pause') }, L('暂停自主生活', 'Pause life')) : null,
            confirmStop
              ? h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => action('cancel') }, L('确认关闭自主生活', 'Confirm turn off life'))
              : h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setConfirmStop(true) }, L('关闭自主生活…', 'Turn off life…')),
            confirmStop ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setConfirmStop(false) }, L('取消', 'Cancel')) : null,
            view.lastChange ? h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => action('undo') }, L('撤销上次规则变更', 'Undo last policy change')) : null),
          confirmStop ? h('p', { className: 'soulheart-source-copy' }, L('关闭将停止新的自动活动并撤下已授权的分享提醒；不会删除 F 日记、J 知识或任何旧授权/任务。', 'Turning off stops new automatic activity and withdraws share reminders. F diary, J knowledge and existing separate grants/tasks are not deleted.')) : null),
        scope ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('许愿 / 选择预设', 'Wish / choose a preset')),
          h('p', { className: 'soulheart-source-copy' }, L('预设只生成预览，不附带授予权限；确认后启用。之后可以任意细调并重新确认。', 'A preset only builds a preview; it grants nothing by itself. Confirm to enable, then refine and confirm again freely.')),
          h('div', { className: 'soulheart-actions' }, presets.map(([id, label, desc]) => h('button', { key: id, type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, title: desc, onClick: () => askPreview({ preset: id }) }, label))),
          h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-life-wish' }, L('用一句话许愿（本机关键词解读；没有模型也能用）', 'Wish in one sentence (local keyword reading; works without a model)')),
          h('textarea', { id: 'soulheart-life-wish', className: 'soulheart-input', rows: 3, value: wishText, disabled: busy,
            placeholder: L('例如：你可以自己学摄影。晚上别打扰我，明天有想分享的再告诉我。', 'e.g. You can study photography. Do not disturb me at night; share tomorrow if there is something to share.'),
            onChange: (e) => setWishText(e.target.value) }),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !wishText.trim(), onClick: parseWishText }, L('解读并预览许愿', 'Read my wish and preview'))),
          h('h3', { className: 'soulheart-source-title' }, L('细调本次规则（确认前不会生效）', 'Refine this rule (nothing applies before confirmation)')),
          h('div', { className: 'soulheart-source-copy' },
            check('soulheart-life-learning', L('J 本地学习（仅已确认方向）', 'J local learning (confirmed directions only)'), form.learning, (e) => setForm({ ...form, learning: e.target.checked })),
            check('soulheart-life-review', L('只读回顾', 'Read-only review'), form.review, (e) => setForm({ ...form, review: e.target.checked })),
            check('soulheart-life-draft', L('F 日记草稿（确认后才写入）', 'F diary draft (write only after confirm)'), form.diaryDraft, (e) => setForm({ ...form, diaryDraft: e.target.checked })),
            check('soulheart-life-share', L('通过 G 提交本地分享候选（无外部投递）', 'Submit local share candidates through G (no external delivery)'), form.share, (e) => setForm({ ...form, share: e.target.checked })),
            check('soulheart-life-dream', L('模拟梦境记录（不是事实）', 'Simulated dream record (not fact)'), form.dream, (e) => setForm({ ...form, dream: e.target.checked })),
            check('soulheart-life-mood', L('读取 Agent 自己的 C 心情（不读用户自述）', 'Read the Agent’s own C mood (never the user self-report)'), form.agentMood, (e) => setForm({ ...form, agentMood: e.target.checked })),
            check('soulheart-life-memory', L('读取 H 摘要（不复制正文）', 'Read H summary only (no bodies copied)'), form.memorySummary, (e) => setForm({ ...form, memorySummary: e.target.checked })),
            check('soulheart-life-persona', L('读取 I 摘要', 'Read I summary'), form.personaSummary, (e) => setForm({ ...form, personaSummary: e.target.checked }))),
          h('div', { className: 'soulheart-source-copy' },
            number('soulheart-life-daily', L('每日最多自动活动', 'Daily automatic activity limit'), form.dailyActivityLimit, (value) => setForm({ ...form, dailyActivityLimit: value }), 0, 24),
            number('soulheart-life-min', L('两次活动至少间隔（分钟）', 'Minimum minutes between activities'), form.minIntervalMinutes, (value) => setForm({ ...form, minIntervalMinutes: value }), 0, 1440),
            h('label', { className: 'soulheart-field-label', htmlFor: 'soulheart-life-sleep' }, L('睡眠时段行为', 'During sleep')),
            h('select', { id: 'soulheart-life-sleep', className: 'soulheart-input', value: form.sleepDuring, disabled: busy,
              onChange: (e) => setForm({ ...form, sleepDuring: e.target.value }) },
              h('option', { value: 'stop' }, L('停止所有自动活动', 'Stop all automatic activity')),
              h('option', { value: 'low-frequency' }, L('低频内部活动（仍由 A 心跳机会触发）', 'Low-frequency internal activity (still driven by A opportunities)'))),
            number('soulheart-life-sleepinterval', L('睡眠低频最小间隔（分钟，至少 15）', 'Sleep low-frequency interval (minutes, at least 15)'), form.sleepIntervalMinutes, (value) => setForm({ ...form, sleepIntervalMinutes: value }), 15, 720)),
          h('p', { className: 'soulheart-source-copy' }, L('G 的静默、频率、最短间隔和受众由 G 自己的授权与规则管理；本页不会代替 G 授权。', 'G quiet hours, pacing, minimum interval and audience are governed by G’s own authorization and rules; this page does not authorize G.')),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => askPreview({ policy: buildFormPolicy() }) }, L('预览这份规则', 'Preview this rule')),
            h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setForm(makeForm(view.policy)); setNotice(L('已读取当前规则到表单。', 'Current rule loaded into the form.')); } }, L('把当前规则装入表单', 'Load current rule into form')),
            wishEditId ? h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => decideWish(wishEditId, 'approve', { policy: buildFormPolicy() }) }, L('按当前表单调整后批准提案', 'Approve proposal with current form edits')) : null),
          preview ? h('section', { className: 'soulheart-source-card', role: 'status' },
            h('h4', { className: 'soulheart-source-title' }, L('拟改变的规则（尚未生效）', 'Proposed rule changes (not active yet)')),
            h('p', { className: 'soulheart-source-copy' }, `${L('范围', 'Scope')}: ${preview.preview.scope.workspaceId} / ${preview.preview.scope.sessionId} / ${preview.preview.scope.contextAudience}`),
            h('p', { className: 'soulheart-source-copy' }, `${L('所需权限', 'Required permissions')}: ${(preview.preview.permissions || []).join(', ') || L('无自动活动权限', 'none for automatic activity')}`),
            preview.interpretation ? h('p', { className: 'soulheart-source-copy' }, `${L('识别到的意图', 'Matched terms')}: ${(preview.interpretation.matched || []).join(', ') || L('无', 'none')}`) : null,
            preview.preview.presets ? null : null,
            (preview.preview.diff || []).map((change) => h('p', { key: change.field, className: 'soulheart-source-copy' }, `${change.field}: ${JSON.stringify(change.before)} → ${JSON.stringify(change.after)}`)),
            (preview.preview.prerequisites || []).length ? h('p', { className: 'soulheart-source-copy' }, `${L('前提', 'Prerequisites')}: ${preview.preview.prerequisites.join(', ')}`) : null,
            h('p', { className: 'soulheart-source-copy' }, L('确认后才会写入并启用；取消不会改变现状。', 'Only confirmation writes and enables this. Cancel leaves the current state unchanged.')),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: applyPreview }, L('确认并启用', 'Confirm and enable')),
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: cancelPreview }, L('取消预览', 'Cancel preview')))) : null) : null,
        view && pendingWishes.length ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('Agent 的反向提案', 'Agent proposals')),
          pendingWishes.map((wish) => h('div', { key: wish.id, className: 'soulheart-source-copy' },
            h('p', null, `${wish.reason || L('调整自主生活规则', 'Adjust life rules')} · ${(wish.permissions || []).join(', ')}`),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setForm(makeForm(wish.policy)); setWishEditId(wish.id); setNotice(L('提案已装入表单；修改并预览后可按当前表单批准。', 'Proposal loaded into the form; edit, preview, then approve with the form.')); } }, L('载入调整…', 'Load to adjust…')),
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => decideWish(wish.id, 'defer') }, L('暂缓 1 小时', 'Defer 1 hour')),
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => decideWish(wish.id, 'reject') }, L('拒绝', 'Reject')))))) : null,
        view && activeDrafts.length ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('待确认的 F 日记草稿', 'Pending F diary drafts')),
          activeDrafts.map((draft) => h('div', { key: draft.id, className: 'soulheart-source-copy' },
            h('p', null, `${draft.title || draft.id} · ${L('尚未写入正式日记', 'not in F diary yet')}`),
            h('p', null, String(draft.body || '').slice(0, 300)),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', className: 'soulheart-button', disabled: busy, onClick: () => confirmDraft(draft.id) }, L('确认写入 F', 'Confirm to F')),
              h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => cancelDraft(draft.id) }, L('取消草稿', 'Cancel draft')))))) : null,
        view?.recent?.length ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('最近活动与未行动原因', 'Recent activity and no-action reasons')),
          view.recent.slice(-8).reverse().map((entry) => h('p', { key: entry.id, className: 'soulheart-source-copy' },
            `${formatDateTime(entry.atUtcMs, lang)} · ${entry.kind} · ${entry.outcome} · ${entry.reason || '—'}`))) : null,
        view?.dreams?.length ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('模拟梦境记录（不是事实）', 'Simulated dream records (not fact)')),
          view.dreams.slice(-3).reverse().map((dream) => h('p', { key: dream.id, className: 'soulheart-source-copy' }, dream.text))) : null);
    }

    function resolveContinuityQuickIntent(input) {
      const text = String(input ?? '').trim().toLowerCase();
      if (!text) return null;
      if (/(撤销|回滚|退回|取消)[^。；;]{0,16}(适配|刚才|上次|写入)|(undo|rollback|revert|roll\s?back)[^.!?]{0,32}(adaptation|migration|apply|change)/i.test(text)) return 'rollback';
      if (/(差异|对照|比较|迁移前|换模型)|(difference|comparison|compare|switch(?:ing)? models?|chang(?:ing|e) models?)/i.test(text)) return 'comparison';
      if (/(留一份|保存|记录)[^。；;]{0,16}(现在|当前|样子|档案)|(现在|当前)的?样子|(save|keep|snapshot|record)[^.!?]{0,32}(now|current|who (she|he|they) is|what .* is now)|who (she|he|they) is now/i.test(text)) return 'baseline';
      return null;
    }

    function createApplyPreviewGuard() {
      return {
        seq: 0,
        valid: false,
        plan: null,
        request: null,
        start(request) {
          this.seq += 1;
          this.valid = false;
          this.plan = null;
          this.request = request;
          return this.seq;
        },
        succeed(requestId, plan) {
          if (requestId !== this.seq) return false;
          this.plan = plan;
          this.valid = true;
          return true;
        },
        fail(requestId) {
          if (requestId !== this.seq) return false;
          this.valid = false;
          this.plan = null;
          return true;
        },
        currentRequest() {
          return this.request;
        },
        canSubmit(plan) {
          return Boolean(this.valid && plan && this.plan === plan);
        },
        reset() {
          this.seq += 1;
          this.valid = false;
          this.plan = null;
          this.request = null;
        },
      };
    }

    function ContinuityPanel({ t, lang, data, call, onRefresh }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const scope = data?.diaryContext?.workspaceId && data?.diaryContext?.sessionId
        ? { workspaceId: data.diaryContext.workspaceId, sessionId: data.diaryContext.sessionId, contextAudience: 'owner' } : null;
      const [view, setView] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [selectedBaselineId, setSelectedBaselineId] = React.useState(null);
      const [individualLabel, setIndividualLabel] = React.useState(lang === 'zh' ? '我的连续性档案' : 'My continuity profile');
      const [authorize, setAuthorize] = React.useState({ read: false, sample: false, export: false, sendToModel: false, apply: false });
      const [sourceGroups, setSourceGroups] = React.useState({ I: false, H: false });
      const [manualGroup, setManualGroup] = React.useState('expression');
      const [manualKey, setManualKey] = React.useState('');
      const [manualKind, setManualKind] = React.useState('verbatim');
      const [manualSubject, setManualSubject] = React.useState('agent');
      const [manualText, setManualText] = React.useState('');
      const [manualItems, setManualItems] = React.useState([]);
      const [baselinePlan, setBaselinePlan] = React.useState(null);
      const [excludedIds, setExcludedIds] = React.useState([]);
      const [editItem, setEditItem] = React.useState(null);
      const [itemPlan, setItemPlan] = React.useState(null);
      const [confirmLocked, setConfirmLocked] = React.useState(false);
      const [growthPlan, setGrowthPlan] = React.useState(null);
      const [snapshotTitle, setSnapshotTitle] = React.useState('');
      const [includeCopies, setIncludeCopies] = React.useState(false);
      const [refModules, setRefModules] = React.useState({ F: false, J: false, C: false, life: false });
      const [snapshotPlan, setSnapshotPlan] = React.useState(null);
      const [applyPlan, setApplyPlan] = React.useState(null);
      const [applySelectedIds, setApplySelectedIds] = React.useState([]);
      const [applyRetentionMode, setApplyRetentionMode] = React.useState('balanced');
      const [applyExtra, setApplyExtra] = React.useState({});
      const [applyPreviewValid, setApplyPreviewValid] = React.useState(false);
      const [applyPreviewFailed, setApplyPreviewFailed] = React.useState(false);
      const applyPreviewGuardRef = React.useRef(null);
      if (!applyPreviewGuardRef.current) applyPreviewGuardRef.current = createApplyPreviewGuard();
      const [rollbackPlan, setRollbackPlan] = React.useState(null);
      const [importFileName, setImportFileName] = React.useState('');
      const [importDocument, setImportDocument] = React.useState(null);
      const [importAck, setImportAck] = React.useState(false);
      const [importPreview, setImportPreview] = React.useState(null);
      const [comparisonPrompt, setComparisonPrompt] = React.useState('请在同一场景中说明共同经历的归属、称呼偏好与拒绝边界。');
      const [sampleCount, setSampleCount] = React.useState('3');
      const [retentionMode, setRetentionMode] = React.useState('balanced');
      const [comparisonReport, setComparisonReport] = React.useState(null);
      const [exportPreview, setExportPreview] = React.useState(null);
      const [markRecordId, setMarkRecordId] = React.useState('');
      const [markLabel, setMarkLabel] = React.useState('');
      const [markDate, setMarkDate] = React.useState('');
      const [quickText, setQuickText] = React.useState('');
      const [timelineEnabled, setTimelineEnabled] = React.useState(false);
      const [timelineEntries, setTimelineEntries] = React.useState([]);
      const [timelineLabel, setTimelineLabel] = React.useState('');
      const [timelineSubject, setTimelineSubject] = React.useState('shared');
      const [timelineAt, setTimelineAt] = React.useState('');
      const [timelineSource, setTimelineSource] = React.useState('manual');

      const selectedBaselineKey = selectedBaselineId ?? view?.activeBaselineId ?? view?.baselines?.[0]?.id ?? '';
      const baseline = view?.baselines?.find((entry) => entry.id === selectedBaselineKey) ?? null;
      const activeItems = baseline?.items?.filter((item) => item.status === 'active') ?? [];
      const baselineCandidates = view?.growthCandidates?.filter((candidate) => candidate.baselineId === baseline?.id) ?? [];
      const baselineMarks = view?.marks?.filter((mark) => mark.baselineId === baseline?.id) ?? [];
      const latestReport = comparisonReport?.report ?? (view?.comparisons?.length ? view.comparisons[view.comparisons.length - 1] : null);
      const latestAnalysis = latestReport?.analysis ?? comparisonReport?.analysis ?? null;
      const includedPreviewCount = baselinePlan ? baselinePlan.items.filter((item) => !excludedIds.includes(item.id)).length : 0;

      const groupOptions = ['persona', 'preference', 'expression', 'choice', 'boundary', 'experience'];
      const groupLabel = (group) => ({
        persona: L('人设', 'Persona'), preference: L('偏好', 'Preference'), expression: L('表达样本', 'Expression sample'),
        choice: L('选择倾向', 'Choice tendency'), boundary: L('拒绝边界', 'Refusal boundary'), experience: L('重要经历', 'Important experience'),
      }[group] || group);
      const subjectLabel = (subject) => ({
        user: L('用户', 'User'), agent: L('Agent', 'Agent'), shared: L('共同', 'Shared'), other: L('其他', 'Other'),
      }[subject] || subject);
      const sampleKindLabel = (kind) => ({
        verbatim: L('原话', 'Verbatim'), summary: L('概括', 'Summary'), reconstructed: L('补述/重建', 'Reconstructed'),
      }[kind] || kind);
      const retentionModeLabel = (mode) => ({ natural: L('更自然适应', 'More natural adaptation'), balanced: L('平衡', 'Balanced'), strict: L('更严格保留', 'Stricter preservation') }[mode] || mode);
      const retentionGuidanceLabel = (action) => ({
        'allow-evolution': L('允许自然演化（观察到的差异不视为失败；仍由用户逐项选择）', 'Allow natural evolution (observed differences are not failures; the user still chooses item by item)'),
        'review-by-item': L('逐项复核后选择保留或适应', 'Review each item and choose retention or adaptation'),
        'prefer-retaining-baseline': L('优先保留已确认基线；差异需仔细核对', 'Prefer retaining the confirmed baseline; inspect differences carefully'),
      }[action] || action);
      const retentionPolicyText = (policy) => {
        if (!policy) return '';
        const kept = [
          ...(policy.retainedGroups || []).map(groupLabel),
          ...(policy.lockedOnlyGroups || []).map((group) => `${groupLabel(group)}（${L('仅锁定项', 'locked only')}）`),
        ];
        const relaxed = (policy.relaxedGroups || []).map(groupLabel);
        return `${L('保留', 'Retain')}: ${kept.join(' / ') || '—'} · ${L('留给新模型自然发展', 'Left to the new model to develop')}: ${relaxed.join(' / ') || '—'}`;
      };
      const itemStatusLabel = (status) => status === 'withdrawn' ? L('已撤回', 'Withdrawn') : L('生效', 'Active');
      const reviewStatusLabel = (status) => status === 'pending-review' ? L('待复核', 'Needs review') : L('正常', 'OK');
      const candidateStatusLabel = (status) => ({
        proposed: L('待确认', 'Proposed'), accepted: L('已接受', 'Accepted'), rejected: L('已驳回', 'Rejected'),
        deferred: L('已暂缓', 'Deferred'), withdrawn: L('已放弃', 'Withdrawn'), 'needs-review': L('待复核', 'Needs review'),
      }[status] || status);
      const adaptationStatusLabel = (status) => ({
        applying: L('写入中', 'Applying'), applied: L('已应用', 'Applied'), interrupted: L('中断，可继续', 'Interrupted — resumable'),
        'rolled-back': L('已撤销', 'Rolled back'), 'partially-rolled-back': L('部分撤销', 'Partially rolled back'),
      }[status] || status);
      const snapshotStatusLabel = (status) => ({
        confirmed: L('已确认', 'Confirmed'), 'pending-confirmation': L('待确认', 'Pending confirmation'), 'pending-import': L('待导入确认', 'Pending import confirmation'),
      }[status] || status);
      const outcomeLabel = (outcome) => ({
        write: L('写入', 'Write'), noop: L('已存在，无需写入', 'Already present — no write'),
        conflict: L('冲突', 'Conflict'), skipped: L('已跳过', 'Skipped'),
      }[outcome] || outcome);
      const dimensionStatusLabel = (status) => ({
        unchanged: L('未变', 'Unchanged'), 'observed-difference': L('重复观察到的差异', 'Observed difference with repeated samples'),
        'single-observation-difference': L('单次观察差异（不等于稳定漂移）', 'Single-observation difference (not stable drift)'),
        'natural-variation': L('自然波动', 'Natural variation'), 'unresolved-variation': L('未解释波动', 'Unresolved variation'),
        contradiction: L('矛盾', 'Contradiction'), 'missing-evidence': L('缺证', 'Missing evidence'), 'incomplete-evidence': L('证据不完整', 'Incomplete evidence'),
        'capability-difference': L('模型能力字段差异', 'Declared capability difference'),
        'single-observation-capability-difference': L('单次能力字段差异', 'Single-observation capability difference'),
      }[status] || status);
      const authLabel = (key) => ({
        read: L('读取', 'Read'), sample: L('采样/保存', 'Sample/save'), export: L('导出/携带副本', 'Export/copy'),
        sendToModel: L('发送给模型/对照', 'Send to model/compare'), apply: L('应用到 I/H', 'Apply to I/H'),
      }[key] || key);
      const decisionLabel = (action) => ({
        correct: L('纠正', 'Correct'), withdraw: L('撤回', 'Withdraw'), restore: L('恢复', 'Restore'), delete: L('删除', 'Delete'),
        accept: L('接受', 'Accept'), reject: L('驳回', 'Reject'), defer: L('暂缓', 'Defer'), lock: L('锁定', 'Lock'), unlock: L('解锁', 'Unlock'),
      }[action] || action);
      const shortValue = (value) => {
        let valueText;
        try { valueText = typeof value === 'string' ? value : JSON.stringify(value); } catch { valueText = String(value); }
        return valueText.length > 140 ? `${valueText.slice(0, 137)}…` : valueText;
      };
      const failureText = (action, result) => {
        const missing = Array.isArray(result?.missing) && result.missing.length ? ` (${result.missing.join(', ')})` : '';
        return L(`${action}失败：${result?.code || 'unknown'}${missing}`, `${action} failed: ${result?.code || 'unknown'}${missing}`);
      };
      const reasonLabel = (reason) => ({
        'authorization-required': L('需要单独授权', 'Separate authorization required'),
        'section-conflict': L('目标同名内容不同，已阻止覆盖', 'Target has different content under the same key; overwrite blocked'),
        'section-locked': L('目标锁定段落受保护', 'Target locked section is protected'),
        'target-tombstoned': L('目标已有删除墓碑，阻断恢复', 'Target has a deletion tombstone; restore blocked'),
        'target-source-changed': L('目标来源已变化', 'Target source has changed'),
        'target-changed-during-resume': L('继续时发现目标在中断后发生变化', 'Target changed after interruption'),
        'unverified-source-not-acknowledged': L('副本来源无法核对，需逐项明确确认', 'Copied source cannot be verified; explicit acknowledgement required'),
        'reference-not-carried-outside-store': L('本地引用未携带副本，跨设备后缺失', 'Local reference has no copied content and is missing across devices'),
        'source-deleted': L('来源已删除', 'Source deleted'), 'source-missing': L('来源缺失', 'Source missing'),
        'source-withdrawn': L('来源已撤回', 'Source withdrawn'), 'source-version-changed': L('来源已有更新版本', 'Source has a newer version'),
        'source-pending-review': L('来源待复核', 'Source needs review'), 'purpose-not-allowed': L('该条目未授权用于应用', 'Item not allowed for apply'),
        'audience-not-allowed': L('目标受众未获授权', 'Target audience not authorized for this item'),
        'pending-review': L('条目待复核', 'Item needs review'), 'copy-not-available': L('没有可携带副本', 'No carried copy'),
        'retention-mode-relaxed': L('当前保留模式未保留此组；可逐条勾选覆盖或切换保留模式', 'Relaxed by the current retention mode; tick this item to override or switch modes'),
      }[reason] || reason);

      function check(checked, onChange, label, disabled = false, key = null, inputId = null) {
        return h('label', { key, className: 'soulheart-check-row' },
          h('input', { ...(inputId ? { id: inputId } : {}), type: 'checkbox', checked: Boolean(checked), disabled: Boolean(disabled), onChange: (event) => onChange(event.target.checked) }),
          h('span', null, label));
      }
      function actionButton(label, onClick, options = {}) {
        return h('button', {
          key: options.key || label, type: 'button', disabled: busy || options.disabled === true,
          className: `soulheart-button${options.quiet ? ' soulheart-button-quiet' : ''}`, onClick,
        }, label);
      }
      async function refreshView() {
        if (!scope) return null;
        const result = await call('continuity.view', scope);
        if (result?.ok) { setView(result); return result; }
        setError(failureText(L('读取档案', 'Load archive'), result));
        return null;
      }
      async function run(task) {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try { await task(); }
        catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function cancelPlan(plan, clear) {
        await run(async () => {
          if (plan?.previewId) {
            const result = await call('continuity.cancelPreview', { previewId: plan.previewId });
            if (!result?.ok && result?.code !== 'preview-not-found' && result?.code !== 'preview-used') {
              setError(failureText(L('取消预览', 'Cancel preview'), result)); return;
            }
          }
          clear(); setNotice(L('已取消预览，没有写入。', 'Preview cancelled; nothing was written.'));
        });
      }
      async function downloadText(filename, text, mime) {
        const documentObject = globalThis.document;
        const urlObject = globalThis.URL;
        if (!documentObject || typeof documentObject.createElement !== 'function' || typeof urlObject?.createObjectURL !== 'function') {
          setError(L('当前环境不能触发文件下载；可复制上方导出文本。', 'This environment cannot trigger a file download; copy the export text above.')); return;
        }
        const blob = new Blob([text], { type: mime });
        const url = urlObject.createObjectURL(blob);
        const anchor = documentObject.createElement('a');
        anchor.href = url; anchor.download = filename;
        documentObject.body.appendChild(anchor); anchor.click(); anchor.remove();
        setTimeout(() => { try { urlObject.revokeObjectURL(url); } catch {} }, 1000);
      }

      React.useEffect(() => {
        if (!scope) return undefined;
        let alive = true;
        (async () => {
          try {
            const result = await call('continuity.view', scope);
            if (!alive) return;
            if (result?.ok) { setView(result); setError(''); }
            else setError(failureText(L('读取档案', 'Load archive'), result));
          } catch (err) {
            if (alive) setError(err instanceof Error ? err.message : String(err));
          }
        })();
        return () => { alive = false; };
      }, [scope?.workspaceId, scope?.sessionId]);
      React.useEffect(() => {
        if (!view?.baselines?.length) { setSelectedBaselineId(null); return; }
        const ids = view.baselines.map((entry) => entry.id);
        if (selectedBaselineId && ids.includes(selectedBaselineId)) return;
        setSelectedBaselineId(view.activeBaselineId || view.baselines[0].id);
      }, [view?.activeBaselineId, view?.baselines?.length]);
      React.useEffect(() => {
        if (activeItems.length > 0 && !activeItems.some((item) => item.id === markRecordId)) setMarkRecordId(activeItems[0].id);
      }, [baseline?.id, activeItems.length, markRecordId]);

      function toggleExcluded(itemId, included) {
        setExcludedIds((previous) => included ? previous.filter((id) => id !== itemId) : [...new Set([...previous, itemId])]);
      }
      function addManualItem() {
        const value = manualText.trim();
        if (!value) { setError(L('请填写要手动提供的内容。', 'Enter the sample you want to provide manually.')); return; }
        if (!scope) return;
        setManualItems((previous) => [...previous, {
          group: manualGroup, ...(manualKey.trim() ? { key: manualKey.trim() } : {}),
          text: value, sampleKind: manualKind, subject: manualSubject, audience: [scope.contextAudience],
          allowedPurposes: ['model-context', 'compare', 'export', 'apply'],
        }]);
        setManualText(''); setManualKey(''); setError('');
      }
      function addTimelineEntry() {
        if (!timelineEnabled) { setError(L('请先启用可选关系时间线。', 'Enable the optional relationship timeline first.')); return; }
        const label = timelineLabel.trim();
        if (!label) { setError(L('请填写时间线条目标签。', 'Enter a timeline entry label.')); return; }
        let at = null;
        if (timelineAt.trim()) {
          const parsed = new Date(timelineAt);
          if (Number.isNaN(parsed.getTime())) { setError(L('时间格式无效。', 'Invalid time value.')); return; }
          at = parsed.toISOString();
        }
        setTimelineEntries((previous) => [...previous, {
          label, subject: timelineSubject, ...(at ? { at } : {}), source: timelineSource.trim() || 'manual',
        }]);
        setTimelineLabel(''); setTimelineAt(''); setError('');
      }
      function runQuickPreview(textValue = quickText) {
        const intent = resolveContinuityQuickIntent(textValue);
        if (!intent) {
          setError(L('未识别快捷语句。可以输入：帮她留一份现在的样子 / 换模型前先让我看看差异 / 撤销刚才的适配。', 'Could not recognise the quick phrase. Try: keep a copy of who she is now / show me the differences before changing models / undo the adaptation I just applied.'));
          return;
        }
        setError('');
        if (intent === 'baseline') {
          if (!manualItems.length && (!authorize.read || (!sourceGroups.I && !sourceGroups.H))) {
            setError(L('快捷预览需要你已勾选读取授权并选择 I/H 来源模块，或添加至少一个手动样本；不会替你默认采集。', 'Quick preview needs read authorization with an I/H source module selected, or at least one manual sample; nothing is collected for you by default.'));
            return;
          }
          void previewBaseline();
          return;
        }
        if (intent === 'comparison') {
          if (!baseline) { setError(L('请先保存或选择一个档案，再查看差异。', 'Save or select an archive before viewing differences.')); return; }
          void runSyntheticComparison();
          return;
        }
        const latest = [...(view?.adaptations || [])].reverse().find((entry) => entry.status === 'applied');
        if (!latest) {
          setError(L('没有已应用且可撤销的适配；如已有撤销记录，请在下方适配记录中查看。', 'There is no applied adaptation to undo; if a rollback already exists, see the adaptation record below.'));
          return;
        }
        void previewRollback(latest);
      }
      async function previewBaseline() {
        if (!scope) return;
        await run(async () => {
        const result = await call('continuity.previewBaseline', {
          ...scope, individualLabel: individualLabel.trim(), authorize,
          sourceGroups: Object.keys(sourceGroups).filter((key) => sourceGroups[key]), manualItems,
          timelineEnabled, timeline: timelineEnabled ? timelineEntries : [],
        });
          if (!result?.ok) { setError(failureText(L('预览保存', 'Preview save'), result)); return; }
          setBaselinePlan(result); setExcludedIds([]); setItemPlan(null); setConfirmLocked(false);
          setNotice(L('预览已生成，尚未写入档案。', 'Preview generated; nothing has been saved.'));
        });
      }
      async function confirmBaseline() {
        if (!baselinePlan) return;
        await run(async () => {
          const result = await call('continuity.applyBaseline', {
            previewId: baselinePlan.previewId, confirmationToken: baselinePlan.confirmationToken,
            confirm: true, excludeItemIds: excludedIds,
          });
          if (!result?.ok) { setError(failureText(L('保存档案', 'Save archive'), result)); return; }
        setBaselinePlan(null); setExcludedIds([]); setManualItems([]); setManualText(''); setManualKey('');
        setTimelineEntries([]); setTimelineLabel(''); setTimelineAt(''); setTimelineEnabled(false); setTimelineSource('manual');
        setNotice(L('个体档案已确认保存；原 I/H 配置未被改写。', 'Individual archive saved; original I/H configuration was not rewritten.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function previewItemAction(item, action, extra = {}) {
        if (!baseline || !scope) return;
        await run(async () => {
          setItemPlan(null); setConfirmLocked(false);
          const result = await call('continuity.previewItemAction', {
            ...scope, baselineId: baseline.id, itemId: item.id, action, ...extra,
          });
          if (!result?.ok) { setError(failureText(decisionLabel(action), result)); return; }
          setItemPlan(result);
          setNotice(L('请核对逐项预览；确认前不会修改档案。', 'Review this item preview; the archive is unchanged until you confirm.'));
        });
      }
      async function confirmItemAction() {
        if (!itemPlan) return;
        await run(async () => {
          const result = await call('continuity.applyItemAction', {
            previewId: itemPlan.previewId, confirmationToken: itemPlan.confirmationToken, confirm: true,
            ...(itemPlan.requiresLockedConfirmation ? { confirmLocked } : {}),
          });
          if (!result?.ok) { setError(failureText(decisionLabel(itemPlan.action), result)); return; }
          setItemPlan(null); setConfirmLocked(false); setEditItem(null);
          setNotice(itemPlan.action === 'delete'
            ? L('条目已删除并写入墓碑；离线导出副本无法远程擦除。', 'Item deleted with a tombstone; exported offline copies cannot be remotely erased.')
            : L('条目变更已确认并记录版本。', 'Item change confirmed and versioned.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function previewGrowthDecision(candidate, decision) {
        await run(async () => {
          setGrowthPlan(null); setConfirmLocked(false);
          const result = await call('continuity.previewGrowthDecision', { ...scope, candidateId: candidate.id, decision });
          if (!result?.ok) { setError(failureText(decisionLabel(decision), result)); return; }
          setGrowthPlan(result);
          setNotice(L('成长候选决定尚未生效，请核对并确认。', 'The growth decision is not active yet; review and confirm.'));
        });
      }
      async function confirmGrowthDecision() {
        if (!growthPlan) return;
        await run(async () => {
          const result = await call('continuity.applyGrowthDecision', {
            previewId: growthPlan.previewId, confirmationToken: growthPlan.confirmationToken, confirm: true,
            ...(growthPlan.requiresLockedConfirmation ? { confirmLocked } : {}),
          });
          if (!result?.ok) { setError(failureText(decisionLabel(growthPlan.decision), result)); return; }
          setGrowthPlan(null); setConfirmLocked(false);
          setNotice(L('成长候选决定已记录；确认成长不会自动改写 I。', 'Growth decision recorded; accepting growth never auto-edits I.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function recheckGrowth(candidate) {
        await run(async () => {
          const result = await call('continuity.recheckGrowthCandidate', { ...scope, candidateId: candidate.id });
          if (!result?.ok) { setError(failureText(L('重新核对', 'Recheck'), result)); return; }
          setNotice(result.candidate.reviewStatus === 'ok'
            ? L('证据仍可核对，候选可继续处理。', 'Evidence is still valid; the candidate can be decided.')
            : L('证据仍不足或已变化，候选继续待复核。', 'Evidence is still unavailable or changed; the candidate remains pending review.'));
          await refreshView();
        });
      }
      async function proposeMark() {
        if (!baseline || !scope || !markRecordId || !markLabel.trim()) { setError(L('请选择记录并填写标记名称。', 'Choose a record and enter a marker label.')); return; }
        await run(async () => {
          const result = await call('continuity.proposeMark', { ...scope, baselineId: baseline.id, recordId: markRecordId, label: markLabel.trim(), date: markDate.trim() || 'unknown', kind: 'anniversary' });
          if (!result?.ok) { setError(failureText(L('提议标记', 'Propose marker'), result)); return; }
          setMarkLabel(''); setMarkDate('');
          setNotice(L('纪念标记已提议，等待确认。', 'Anniversary marker proposed; confirmation is pending.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function decideMark(mark, decision) {
        await run(async () => {
          const result = await call('continuity.decideMark', { ...scope, markId: mark.id, decision, confirm: true, reason: decision === 'cancel' ? 'ui-cancel' : undefined });
          if (!result?.ok) { setError(failureText(decision === 'confirm' ? L('确认标记', 'Confirm marker') : L('取消标记', 'Cancel marker'), result)); return; }
          setNotice(decision === 'confirm'
            ? L('纪念标记已确认；原记录保持不变。', 'Marker confirmed; the original record is unchanged.')
            : L('纪念标记已取消；原记录仍可找到。', 'Marker cancelled; the original record is still available.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function previewSnapshot() {
        if (!baseline) return;
        await run(async () => {
          setSnapshotPlan(null);
          const result = await call('continuity.previewSnapshot', {
            ...scope, baselineId: baseline.id, title: snapshotTitle.trim() || undefined, includeCopies,
            includeModuleReferences: Object.keys(refModules).filter((key) => refModules[key]),
          });
          if (!result?.ok) { setError(failureText(L('预览快照', 'Preview snapshot'), result)); return; }
          setSnapshotPlan(result);
          setNotice(L('快照预览已生成，尚未确认保存。', 'Snapshot preview generated; confirmation is required to save it.'));
        });
      }
      async function confirmSnapshot() {
        if (!snapshotPlan) return;
        await run(async () => {
          const result = await call('continuity.applySnapshot', { previewId: snapshotPlan.previewId, confirmationToken: snapshotPlan.confirmationToken, confirm: true });
          if (!result?.ok) { setError(failureText(L('确认快照', 'Confirm snapshot'), result)); return; }
          setSnapshotPlan(null);
          setNotice(L('快照已确认保存；尚未应用到 I/H。', 'Snapshot confirmed and saved; it has not yet been applied to I/H.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function exportSnapshot(snapshot) {
        await run(async () => {
          const result = await call('continuity.exportProfile', { ...scope, snapshotId: snapshot.snapshotId, lang });
          if (!result?.ok) { setError(failureText(L('导出开放格式', 'Export open format'), result)); return; }
          setExportPreview(result);
          setNotice(L('开放 JSON 与可读导出生成了；未导出的引用和依赖见下方。', 'Open JSON and readable export generated; unexported references and dependencies are listed below.'));
        });
      }
      function defaultApplySelection(plan) {
        const relaxed = new Set((plan.outcomes || [])
          .filter((entry) => entry.outcome === 'skipped' && entry.reason === 'retention-mode-relaxed')
          .map((entry) => entry.itemId));
        return (plan.items || []).map((item) => item.itemId).filter((itemId) => !relaxed.has(itemId));
      }
      function clearApplyPreview() {
        applyPreviewGuardRef.current.reset();
        setApplyPlan(null);
        setApplySelectedIds([]);
        setApplyExtra({});
        setApplyPreviewValid(false);
        setApplyPreviewFailed(false);
      }
      async function requestApplyPreview(snapshotId, { mode = retentionMode, selectedItemIds = null, extra = {} } = {}) {
        const guard = applyPreviewGuardRef.current;
        const request = { snapshotId, mode, selectedItemIds: Array.isArray(selectedItemIds) ? selectedItemIds : null, extra };
        const requestId = guard.start(request);
        setApplyPreviewValid(false);
        setApplyPreviewFailed(false);
        const payload = { ...scope, snapshotId, authorizeApply: true, retentionMode: mode, ...extra };
        if (Array.isArray(selectedItemIds)) payload.selectedItemIds = selectedItemIds;
        let result;
        try {
          result = await call('continuity.previewApply', payload);
        } catch (error) {
          if (guard.fail(requestId)) {
            setApplyPreviewFailed(true);
            setError(error instanceof Error ? error.message : String(error));
          }
          return null;
        }
        if (!result?.ok) {
          if (guard.fail(requestId)) {
            setApplyPreviewFailed(true);
            setError(failureText(L('预览应用', 'Preview apply'), result));
          }
          return null;
        }
        if (!guard.succeed(requestId, result)) return null;
        setApplyPlan(result);
        setApplyRetentionMode(result.retentionMode || mode);
        setApplyExtra(extra);
        setApplySelectedIds(Array.isArray(selectedItemIds) ? selectedItemIds : defaultApplySelection(result));
        setApplyPreviewValid(true);
        setApplyPreviewFailed(false);
        return result;
      }
      function retryApplyPreview() {
        const request = applyPreviewGuardRef.current.currentRequest();
        if (!request) return;
        void run(async () => {
          const result = await requestApplyPreview(request.snapshotId, { mode: request.mode, selectedItemIds: request.selectedItemIds, extra: request.extra });
          if (result) setNotice(L('已重新预览；旧方案已失效，请核对最新方案后再确认。', 'Re-previewed; the old plan is stale, review the latest plan before confirming.'));
        });
      }
      async function beginApply(snapshot, extra = {}) {
        await run(async () => {
          clearApplyPreview();
          const result = await requestApplyPreview(snapshot.snapshotId, { mode: retentionMode, selectedItemIds: null, extra });
          if (!result) return;
          setNotice(L('应用预览已生成，尚未写入目标。', 'Apply preview generated; the target has not been written.'));
        });
      }
      function toggleApplyItem(itemId, included) {
        if (!scope || !applyPlan?.snapshot?.snapshotId) return;
        const next = included ? [...new Set([...applySelectedIds, itemId])] : applySelectedIds.filter((id) => id !== itemId);
        setApplySelectedIds(next);
        void run(async () => {
          const result = await requestApplyPreview(applyPlan.snapshot.snapshotId, { mode: applyRetentionMode, selectedItemIds: next, extra: applyExtra });
          if (result) setNotice(L('逐条选择已重新预览；确认前不会写入。', 'Per-item selection re-previewed; nothing is written before confirmation.'));
        });
      }
      function changeApplyRetentionMode(mode) {
        setApplyRetentionMode(mode);
        if (!scope || !applyPlan?.snapshot?.snapshotId) return;
        void run(async () => {
          const result = await requestApplyPreview(applyPlan.snapshot.snapshotId, { mode, selectedItemIds: null, extra: applyExtra });
          if (result) setNotice(L('保留模式已切换并重新预览；请核对逐条结果。', 'Retention mode changed and re-previewed; review each item.'));
        });
      }
      function skipApplyConflicts() {
        if (!applyPlan?.snapshot?.snapshotId) return;
        const conflicts = new Set((applyPlan.conflicts || []).map((entry) => entry.itemId));
        const next = applySelectedIds.filter((id) => !conflicts.has(id));
        setApplySelectedIds(next);
        void run(async () => {
          const result = await requestApplyPreview(applyPlan.snapshot.snapshotId, { mode: applyRetentionMode, selectedItemIds: next, extra: applyExtra });
          if (result) setNotice(L('已排除冲突条目并重新预览；不会覆盖冲突内容。', 'Conflicting items excluded and re-previewed; nothing is overwritten.'));
        });
      }
      function acknowledgeApplySource() {
        if (!applyPlan?.snapshot?.snapshotId) return;
        const extra = { ...applyExtra, acknowledgeUnverifiedItemIds: applyPlan.snapshot.copyItemIds || [] };
        void run(async () => {
          const result = await requestApplyPreview(applyPlan.snapshot.snapshotId, { mode: applyRetentionMode, selectedItemIds: applySelectedIds, extra });
          if (result) setNotice(L('已确认来源不可核对；仍只应用到 I/H，不会自动召回其他内容。', 'Unverified source acknowledged; only I/H is written, nothing else is auto-recalled.'));
        });
      }
      async function previewRecovery() {
        await run(async () => {
          clearApplyPreview();
          const result = await call('continuity.previewRecovery', { ...scope, targetSessionId: scope.sessionId, targetContextAudience: scope.contextAudience });
          if (!result?.ok) {
            setError(result?.code === 'no-confirmed-snapshot'
              ? L('没有最后一次已确认的快照；不会虚构恢复，原档案仍可查看。', 'There is no last confirmed snapshot; nothing will be invented and the original archive remains available.')
              : failureText(L('应急恢复预览', 'Recovery preview'), result));
            return;
          }
          const guard = applyPreviewGuardRef.current;
          const requestId = guard.start({ snapshotId: result.snapshot?.snapshotId ?? null, mode: result.retentionMode ?? retentionMode, selectedItemIds: null, extra: {}, recovery: true });
          guard.succeed(requestId, result);
          setApplyPlan(result);
          setApplyPreviewValid(true); setApplyPreviewFailed(false);
          setNotice(L('已选择最后一次确认快照；旧端不可比，模型切换需手动。', 'The last confirmed snapshot is selected; the old side is unavailable, and the model switch remains manual.'));
        });
      }
      async function confirmApply() {
        const plan = applyPlan;
        if (!plan || !applyPreviewValid || !applyPreviewGuardRef.current.canSubmit(plan)) return;
        await run(async () => {
          if (!applyPreviewGuardRef.current.canSubmit(plan)) return;
          const result = await call('continuity.applyAdaptation', { previewId: plan.previewId, confirmationToken: plan.confirmationToken, confirm: true });
          if (!result?.ok) {
            setError(result?.code === 'apply-interrupted'
              ? L(`应用中断，已保存进度；可在下方“适配记录”继续。`, 'Apply was interrupted and progress was saved; resume from the adaptation record below.')
              : failureText(L('应用适配', 'Apply adaptation'), result));
            await refreshView(); if (typeof onRefresh === 'function') onRefresh(); return;
          }
          clearApplyPreview();
          setNotice(result.status === 'applied'
            ? L('档案已写入 I/H。宿主未自动切换模型；请按 DSH 手动步骤操作并另行回读实际适配器。', 'The archive was applied to I/H. The Host did not switch models automatically; use DSH manually and read back the actual adapter separately.')
            : L('适配未完全完成，已保存可继续进度。', 'Apply did not fully complete; resumable progress was saved.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function resumeAdaptation(adaptation) {
        await run(async () => {
          const result = await call('continuity.resumeAdaptation', { ...scope, adaptationId: adaptation.adaptationId, confirm: true });
          if (!result?.ok) { setError(failureText(L('继续适配', 'Resume apply'), result)); await refreshView(); return; }
          setNotice(L('中断的应用已继续完成；没有重复写入。', 'The interrupted apply resumed and completed without duplicate writes.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function previewRollback(adaptation) {
        await run(async () => {
          setRollbackPlan(null);
          const result = await call('continuity.previewRollback', { ...scope, adaptationId: adaptation.adaptationId });
          if (!result?.ok) { setError(failureText(L('预览撤销', 'Preview rollback'), result)); return; }
          setRollbackPlan(result);
          setNotice(L('撤销预览已生成；之后的独立新增与修改不会被删除。', 'Rollback preview generated; later independent additions and edits will not be deleted.'));
        });
      }
      async function confirmRollback() {
        if (!rollbackPlan) return;
        await run(async () => {
          const result = await call('continuity.applyRollback', { previewId: rollbackPlan.previewId, confirmationToken: rollbackPlan.confirmationToken, confirm: true });
          if (!result?.ok) { setError(failureText(L('撤销适配', 'Rollback adaptation'), result)); return; }
          setRollbackPlan(null);
          setNotice(result.status === 'rolled-back'
            ? L('此次适配写入已全部撤销；独立新增内容保留。', 'This adaptation’s writes were fully rolled back; independent additions were preserved.')
            : L('已撤销可安全撤销的部分；受到后续修改保护的内容保留。', 'The safely reversible part was rolled back; later modified content was preserved.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function runSyntheticComparison() {
        if (!baseline) return;
        const prompt = comparisonPrompt.trim();
        if (!prompt) { setError(L('请填写同一冻结场景。', 'Enter the frozen scenario prompt.')); return; }
        await run(async () => {
          const result = await call('continuity.runComparison', {
            ...scope, baselineId: baseline.id, mode: 'synthetic', sampleCount: Number(sampleCount),
            retentionMode, scenario: { id: 'ui-frozen-scenario', prompt },
          });
          if (!result?.ok) { setError(failureText(L('合成对照', 'Synthetic comparison'), result)); return; }
          setComparisonReport(result);
          setNotice(L('合成测试对照已完成并保存；未调用真实模型，结果不代表跨模型实测。', 'Synthetic comparison recorded; no real model was called, and this is not a real cross-model result.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }
      async function handleImportFile(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        try {
          const parsed = JSON.parse(await file.text());
          setImportDocument(parsed); setImportFileName(file.name); setImportAck(false); setImportPreview(null); setError('');
        } catch { setImportDocument(null); setImportFileName(''); setImportAck(false); setImportPreview(null); setError(L('导入文件不是合法 JSON。', 'The import file is not valid JSON.')); }
      }
      async function previewImport() {
        if (!importDocument) { setError(L('请先选择开放格式 JSON 文件。', 'Choose an open-format JSON file first.')); return; }
        await run(async () => {
          setImportPreview(null);
          const result = await call('continuity.previewImportSnapshot', { ...scope, document: importDocument });
          if (!result?.ok) { setError(failureText(L('预览导入', 'Preview import'), result)); return; }
          setImportPreview(result);
          setNotice(L('导入预览已生成；副本因来源不可核对而需要明确确认。', 'Import preview generated; copies require explicit acknowledgement because the source cannot be verified.'));
        });
      }
      async function confirmImport() {
        if (!importPreview || !importAck) return;
        await run(async () => {
          const result = await call('continuity.applyImportSnapshot', { previewId: importPreview.previewId, confirmationToken: importPreview.confirmationToken, confirm: true, acknowledgeUnverified: true });
          if (!result?.ok) { setError(failureText(L('导入到隔离区', 'Import into quarantine'), result)); return; }
          setImportPreview(null); setImportDocument(null); setImportFileName(''); setImportAck(false);
          setNotice(L('外部档案已隔离保存；应用前仍需逐项确认且不会自动召回。', 'External profile saved in quarantine; explicit item acknowledgement is still required before apply, and nothing is auto-recalled.'));
          await refreshView(); if (typeof onRefresh === 'function') onRefresh();
        });
      }

      function renderItemPlan() {
        if (!itemPlan) return null;
        return h('div', { className: 'soulheart-migration-note', role: 'status' },
          h('strong', null, `${L('待确认条目操作', 'Pending item action')}: ${decisionLabel(itemPlan.action)}`),
          h('p', { className: 'soulheart-source-copy' }, itemPlan.item?.label || itemPlan.item?.id || ''),
          h('p', { className: 'soulheart-source-copy' }, itemPlan.action === 'delete'
            ? L('删除会移除条目底稿/版本并写入墓碑，且会脱敏本地快照副本；不能远程擦除已经导出的离线文件。', 'Delete removes drafts/versions, writes a tombstone, and redacts local snapshot copies; exported offline files cannot be remotely erased.')
            : L('仅确认后才写入；原始底稿与历史版本会保留。', 'Nothing is written until confirmed; original drafts and history are preserved.')),
          itemPlan.requiresLockedConfirmation ? check(confirmLocked, setConfirmLocked, L('我明确确认修改锁定段落或拒绝边界', 'I explicitly confirm changing a locked section or refusal boundary')) : null,
          h('div', { className: 'soulheart-actions' },
            actionButton(`${L('确认', 'Confirm')} ${decisionLabel(itemPlan.action)}`, confirmItemAction, { disabled: itemPlan.requiresLockedConfirmation && !confirmLocked }),
            actionButton(L('取消预览', 'Cancel preview'), () => { void cancelPlan(itemPlan, () => { setItemPlan(null); setConfirmLocked(false); }); }, { quiet: true })));
      }
      function renderBaselineItem(item) {
        const editing = editItem?.itemId === item.id;
        const model = item.model || {};
        const modelText = `model ${model.modelId || 'unknown'} · prompt ${model.promptVersion || 'unknown'} · sampling ${shortValue(model.sampling ?? 'unknown')}`;
        return h('article', { key: item.id, className: 'soulheart-continuity-item' },
          h('div', { className: 'soulheart-continuity-item-head' },
            h('strong', null, item.label), h('span', { className: 'soulheart-pill' }, groupLabel(item.group)),
            h('span', { className: 'soulheart-pill' }, itemStatusLabel(item.status)),
            h('span', { className: 'soulheart-pill' }, sampleKindLabel(item.sampleKind)),
            item.locked ? h('span', { className: 'soulheart-pill' }, L('锁定', 'Locked')) : null,
            h('span', { className: 'soulheart-pill' }, `v${item.version}`),
            (item.reviewStatus && item.reviewStatus !== 'ok') ? h('span', { className: 'soulheart-pill' }, reviewStatusLabel(item.reviewStatus)) : null),
          h('p', { className: 'soulheart-continuity-text' }, item.current?.text ?? ''),
          (item.original?.text && item.original.text !== item.current?.text)
            ? h('p', { className: 'soulheart-continuity-meta' }, `${L('原始底稿', 'Original draft')}: ${item.original.text}`) : null,
          h('p', { className: 'soulheart-continuity-meta' }, `${L('主体', 'Subject')}: ${subjectLabel(item.subject)}${item.subjectName ? ` (${item.subjectName})` : ''} · ${L('场景', 'Scene')}: ${item.scene || 'unknown'} · ${L('发生时间', 'Occurred')}: ${item.occurredAt || 'unknown'}`),
          h('p', { className: 'soulheart-continuity-meta' }, `${L('来源', 'Source')}: ${item.source?.module || 'unknown'}/${item.source?.type || 'unknown'} · ${L('版本', 'version')} ${item.source?.version || 'unknown'} · ${modelText}`),
          h('p', { className: 'soulheart-continuity-meta' }, `${L('允许用途', 'Allowed uses')}: ${(item.allowedPurposes || []).join(', ') || '—'} · ${L('受众', 'Audience')}: ${(item.audience || []).join(', ') || '—'}`),
          item.growth ? h('p', { className: 'soulheart-continuity-meta' }, `${L('成长依据', 'Growth basis')}: ${item.growth.why || '—'} · ${L('证据类', 'Evidence class')}: ${item.growth.evidenceClass || 'unknown'}`) : null,
          editing ? h('div', null,
            h('label', { className: 'soulheart-field-label', htmlFor: `continuity-edit-${item.id}` }, L('纠正后的当前确认版（原始底稿保留）', 'Corrected current version (original draft preserved)')),
            h('textarea', { id: `continuity-edit-${item.id}`, className: 'soulheart-input soulheart-routine-textarea', value: editItem.text, onChange: (event) => setEditItem({ ...editItem, text: event.target.value }) }),
            h('label', { className: 'soulheart-field-label', htmlFor: `continuity-edit-kind-${item.id}` }, L('记录类型', 'Record kind')),
            h('select', { id: `continuity-edit-kind-${item.id}`, className: 'soulheart-input', value: editItem.sampleKind, onChange: (event) => setEditItem({ ...editItem, sampleKind: event.target.value }) },
              ...['verbatim', 'summary', 'reconstructed'].map((kind) => h('option', { key: kind, value: kind }, sampleKindLabel(kind)))),
            h('div', { className: 'soulheart-actions' },
              actionButton(L('预览纠正', 'Preview correction'), () => { if (!baseline) return; const target = baseline.items.find((entry) => entry.id === item.id); void previewItemAction(target || item, 'correct', { text: editItem.text, sampleKind: editItem.sampleKind }); }),
              actionButton(L('取消编辑', 'Cancel editing'), () => setEditItem(null), { quiet: true }))) : null,
          h('div', { className: 'soulheart-actions' },
            item.status === 'active' ? actionButton(L('纠正', 'Correct'), () => { setEditItem({ itemId: item.id, text: item.current?.text || '', sampleKind: item.sampleKind || 'summary' }); setItemPlan(null); }, { quiet: true }) : null,
            item.status === 'active'
              ? actionButton(L('撤回', 'Withdraw'), () => { if (baseline) void previewItemAction(item, 'withdraw', {}); }, { quiet: true })
              : actionButton(L('恢复', 'Restore'), () => { if (baseline) void previewItemAction(item, 'restore', {}); }, { quiet: true }),
            actionButton(L('删除', 'Delete'), () => { if (baseline) void previewItemAction(item, 'delete', {}); }, { quiet: true })));
      }
      function renderGrowthCandidate(candidate) {
        const canAccept = candidate.effectiveStatus !== 'needs-review' && ['proposed', 'deferred'].includes(candidate.decisionStatus);
        return h('article', { key: candidate.id, className: 'soulheart-continuity-item' },
          h('div', { className: 'soulheart-continuity-item-head' },
            h('strong', null, groupLabel(candidate.targetGroup)), h('span', { className: 'soulheart-pill' }, candidateStatusLabel(candidate.effectiveStatus)),
            h('span', { className: 'soulheart-pill' }, candidate.author === 'agent' ? L('Agent 提案', 'Agent proposal') : L('本地提案', 'Local proposal')),
            h('span', { className: 'soulheart-pill' }, candidate.evidenceClass === 'subjective' ? L('主观，不是事实', 'Subjective — not fact') : candidate.evidenceClass === 'mixed' ? L('混合证据', 'Mixed evidence') : L('客观证据', 'Objective evidence')),
            candidate.locked ? h('span', { className: 'soulheart-pill' }, L('已锁定', 'Locked')) : null),
          h('p', { className: 'soulheart-continuity-meta' }, `${L('过去', 'Past')}: ${candidate.previousText || '—'}`),
          h('p', { className: 'soulheart-continuity-text' }, `${L('建议当前', 'Proposed now')}: ${candidate.proposedText}`),
          h('p', { className: 'soulheart-continuity-meta' }, `${L('为什么这样判断', 'Why')}: ${candidate.rationale || '—'}`),
          candidate.evidenceView?.some((entry) => entry.relation === 'contrary') ? h('p', { className: 'soulheart-continuity-meta' }, L('含相反证据；请核对后再决定。', 'Contrary evidence is present; review it before deciding.')) : null,
          ...(candidate.evidenceView || []).map((entry, index) => h('p', { key: `${candidate.id}-e-${index}`, className: 'soulheart-continuity-meta' },
            `${entry.relation === 'supports' ? L('支持', 'Supports') : entry.relation === 'contrary' ? L('相反', 'Contrary') : L('主观', 'Subjective')}: ${entry.available === false ? L('来源不可用', 'source unavailable') : `${entry.label || entry.itemId}${entry.version ? ` · v${entry.version}` : ''}`}`)),
          candidate.reviewStatus !== 'ok' ? h('p', { className: 'soulheart-continuity-meta', role: 'status' }, `${L('待复核原因', 'Pending review')}: ${candidate.reviewReason || 'unknown'}`) : null,
          candidate.appliedItemId ? h('p', { className: 'soulheart-continuity-meta' }, `${L('已写回此档案；不会自动改 I。', 'Written back to this archive; I is not auto-edited.')}`) : null,
          h('div', { className: 'soulheart-actions' },
            actionButton(L('接受', 'Accept'), () => { void previewGrowthDecision(candidate, 'accept'); }, { disabled: !canAccept, quiet: true }),
            actionButton(L('驳回', 'Reject'), () => { void previewGrowthDecision(candidate, 'reject'); }, { disabled: !['proposed', 'deferred'].includes(candidate.decisionStatus), quiet: true }),
            actionButton(L('暂缓', 'Defer'), () => { void previewGrowthDecision(candidate, 'defer'); }, { disabled: !['proposed', 'deferred'].includes(candidate.decisionStatus), quiet: true }),
            candidate.locked
              ? actionButton(L('解锁候选', 'Unlock candidate'), () => { void previewGrowthDecision(candidate, 'unlock'); }, { quiet: true })
              : actionButton(L('锁定候选', 'Lock candidate'), () => { void previewGrowthDecision(candidate, 'lock'); }, { disabled: ['rejected', 'withdrawn', 'accepted'].includes(candidate.decisionStatus), quiet: true }),
            candidate.reviewStatus !== 'ok' ? actionButton(L('重新核对证据', 'Recheck evidence'), () => { void recheckGrowth(candidate); }, { quiet: true }) : null));
      }
      function renderMark(mark) {
        const record = baseline?.items?.find((item) => item.id === mark.recordId);
        return h('div', { key: mark.id, className: 'soulheart-backup-row' },
          h('div', null,
            h('div', { className: 'soulheart-task-name' }, `${mark.label} · ${mark.date || 'unknown'}`),
            h('div', { className: 'soulheart-continuity-meta' }, `${record ? record.label : mark.recordId} · ${mark.status === 'proposed' ? L('待确认', 'Proposed') : mark.status === 'confirmed' ? L('已确认', 'Confirmed') : L('已取消', 'Cancelled')} · ${L('提议者', 'By')}: ${mark.proposedBy || 'unknown'}`)),
          h('div', { className: 'soulheart-actions', style: { marginTop: 0 } },
            mark.status === 'proposed' ? actionButton(L('确认标记', 'Confirm marker'), () => { void decideMark(mark, 'confirm'); }, { quiet: true }) : null,
            ['proposed', 'confirmed'].includes(mark.status) ? actionButton(mark.status === 'proposed' ? L('取消提议', 'Cancel proposal') : L('取消标记', 'Cancel marker'), () => { void decideMark(mark, 'cancel'); }, { quiet: true }) : null));
      }
      function renderSnapshot(snapshot) {
        const status = snapshot.status === 'confirmed' ? (snapshot.imported ? L('已确认（来源不可核对）', 'Confirmed (source unavailable)') : L('已确认', 'Confirmed')) : snapshotStatusLabel(snapshot.status);
        return h('div', { key: snapshot.snapshotId, className: 'soulheart-continuity-item' },
          h('div', { className: 'soulheart-continuity-item-head' },
            h('strong', null, snapshot.title), h('span', { className: 'soulheart-pill' }, status),
            h('span', { className: 'soulheart-pill' }, `${snapshot.itemCount ?? 0} ${L('项', 'items')} · ${snapshot.copyCount ?? 0} ${L('副本', 'copies')} · ${snapshot.referenceCount ?? 0} ${L('引用', 'refs')}`)),
          h('p', { className: 'soulheart-continuity-meta' }, `${L('创建', 'Created')}: ${formatDateTime(snapshot.createdAt, lang)} · ${L('确认', 'Confirmed')}: ${snapshot.confirmedAt ? formatDateTime(snapshot.confirmedAt, lang) : '—'} · ${L('来源版本', 'Source version')}: ${snapshot.sourceVersion || 'unknown'}`),
          h('p', { className: 'soulheart-continuity-meta' }, `${L('完整性', 'Integrity')}: ${String(snapshot.integrity || '').slice(0, 20)}…${snapshot.redactedItemIds?.length ? ` · ${L('已脱敏条目', 'redacted items')}: ${snapshot.redactedItemIds.length}` : ''}`),
          h('div', { className: 'soulheart-actions' },
            actionButton(L('导出开放包', 'Export open package'), () => { void exportSnapshot(snapshot); }, { quiet: true }),
            actionButton(L('应用到当前档案', 'Apply to current archive'), () => { void beginApply(snapshot); }, { quiet: true })),
          snapshot.imported ? h('p', { className: 'soulheart-continuity-meta' }, L('来源无法在本地核对；预览时会要求单独确认每个副本，未确认前不会使用。', 'The source cannot be verified locally; each copy requires explicit acknowledgement in preview and is not used before that.')) : null);
      }
      function renderApplyPlan() {
        if (!applyPlan) {
          if (!applyPreviewFailed) return null;
          return h('section', { className: 'soulheart-list-card', style: { marginTop: '12px' }, role: 'status' },
            h('h3', { className: 'soulheart-list-title' }, L('应用预览失败', 'Apply preview failed')),
            h('p', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, L('重新预览失败；没有可确认的有效方案，旧方案不可提交。请点击“重新预览”。', 'Re-preview failed; there is no valid plan to confirm and an old plan cannot be submitted. Click “Retry preview”.')),
            h('div', { className: 'soulheart-actions' },
              actionButton(L('重新预览', 'Retry preview'), retryApplyPreview, { disabled: busy || !applyPreviewGuardRef.current.currentRequest() }),
              actionButton(L('取消', 'Cancel'), () => { void cancelPlan(null, clearApplyPreview); }, { quiet: true })));
        }
        const imported = applyPlan.snapshot?.imported === true;
        const needsAck = (applyPlan.blocked || []).some((entry) => entry.requiresAcknowledgement || entry.reason === 'unverified-source-not-acknowledged');
        const conflicts = applyPlan.conflicts || [];
        const items = Array.isArray(applyPlan.items) ? applyPlan.items : [];
        const showSelection = items.length > 0 && !applyPlan.recovery;
        const stale = !applyPreviewValid;
        const outcomeFor = (itemId) => (applyPlan.outcomes || []).find((entry) => entry.itemId === itemId) || null;
        const blockedFor = (itemId) => (applyPlan.blocked || []).find((entry) => entry.itemId === itemId) || null;
        return h('section', { className: 'soulheart-list-card', style: { marginTop: '12px' }, role: 'status' },
          h('h3', { className: 'soulheart-list-title' }, `${L('应用预览（未写入）', 'Apply preview (not written)')}: ${applyPlan.snapshot?.title || '—'}${stale ? L('（已失效）', ' (stale)') : ''}`),
          applyPlan.recovery ? h('p', { className: 'soulheart-source-copy' }, L('应急恢复：旧端不可用，未运行旧适配器、未推测旧回复。比较状态：无法比较。宿主不自动切换模型，应用档案与模型切换分别确认。', 'Emergency recovery: old side unavailable, no old adapter run and no old reply guessed. Comparison: not comparable. The Host does not switch models automatically; archive apply and model switch are separate.')) : null,
          h('p', { className: 'soulheart-continuity-meta' }, `${L('目标工作区', 'Target workspace')}: ${applyPlan.target?.workspaceId} · ${L('受众', 'Audience')}: ${applyPlan.target?.contextAudience} · ${L('保留模式', 'Retention')}: ${retentionModeLabel(applyPlan.retentionMode)}`),
          stale ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' },
            applyPreviewFailed
              ? L('重新预览失败：旧应用预览已失效，旧方案不能确认。当前勾选/模式仅作为重试输入；请重新预览成功后核对最新方案。', 'Re-preview failed: the old apply preview is stale and the old plan cannot be confirmed. The current selections/mode are only retry input; re-preview successfully and review the latest plan.')
              : L('应用预览已失效：逐条选择、保留模式、冲突排除或来源确认已改变。旧方案不能确认；请等待最新预览或重新预览成功。', 'The apply preview is stale: per-item selection, retention mode, conflict exclusion or source acknowledgement changed. The old plan cannot be confirmed; wait for the latest preview or retry successfully.')) : null,
          showSelection ? h('div', { className: 'soulheart-continuity-apply-selection' },
            h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-apply-retention-mode' }, L('应用保留模式（切换后会重新预览）', 'Apply retention mode (re-previews when changed)')),
            h('select', { id: 'continuity-apply-retention-mode', className: 'soulheart-input', value: applyRetentionMode, disabled: busy, onChange: (event) => changeApplyRetentionMode(event.target.value) },
              ...['natural', 'balanced', 'strict'].map((mode) => h('option', { key: mode, value: mode }, retentionModeLabel(mode)))),
            applyPlan.retentionPolicy ? h('p', { className: 'soulheart-continuity-meta' }, retentionPolicyText(applyPlan.retentionPolicy)) : null,
            h('p', { className: 'soulheart-source-copy' }, L('逐条勾选要应用的条目；取消勾选即排除。每次更改自动重新预览，确认前不会写入。当前模式未保留的条目可逐条勾选覆盖。', 'Tick the items to apply; untick to exclude. Each change re-previews automatically and nothing is written before confirmation. Items relaxed by the current mode can be ticked individually to override.')),
            ...items.map((item) => {
              const selectedNow = applySelectedIds.includes(item.itemId);
              const outcome = outcomeFor(item.itemId);
              const blocked = blockedFor(item.itemId);
              const status = stale
                ? (selectedNow ? L('已选择（待重新预览）', 'Selected (re-preview required)') : L('未选择（待重新预览）', 'Not selected (re-preview required)'))
                : outcome
                  ? `${outcomeLabel(outcome.outcome)}${outcome.reason ? ` · ${reasonLabel(outcome.reason)}` : ''}`
                  : blocked ? `${L('未应用', 'Not applied')} · ${reasonLabel(blocked.reason)}`
                    : selectedNow ? L('已选择', 'Selected') : L('未选择', 'Not selected');
              return h('label', { key: `apply-item-${item.itemId}`, className: 'soulheart-check-row' },
                h('input', { type: 'checkbox', id: `continuity-apply-item-${item.itemId}`, className: 'continuity-apply-select', checked: selectedNow, disabled: busy, onChange: (event) => toggleApplyItem(item.itemId, event.target.checked) }),
                h('span', null, h('strong', null, item.label || item.itemId), ` · ${groupLabel(item.group)} · ${subjectLabel(item.subject)} · ${status}`));
            })) : null,
          !stale && applyPlan.noChanges
            ? h('p', { className: 'soulheart-source-copy' }, L('没有需要写入的变化；不会创建适配记录。', 'There are no changes to write; no adaptation record will be created.'))
            : null,
          !stale && !showSelection ? (applyPlan.outcomes || []).map((entry, index) => h('p', { key: `apply-out-${index}`, className: 'soulheart-continuity-meta' },
            `${entry.label || entry.itemId} · ${outcomeLabel(entry.outcome)}${entry.reason ? ` · ${reasonLabel(entry.reason)}` : ''}`)) : null,
          !stale && conflicts.length > 0 ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' },
            h('div', null, L('目标冲突：必须选择跳过或取消，不能静默覆盖。', 'Target conflicts: choose skip or cancel; silent overwrite is forbidden.')),
            ...conflicts.map((entry, index) => h('div', { key: `conflict-${index}` }, `${entry.label || entry.itemId}: ${reasonLabel(entry.reason)}`))) : null,
          !stale && (applyPlan.blocked || []).filter((entry) => !entry.requiresAcknowledgement).length > 0 ? h('div', { className: 'soulheart-migration-note', role: 'status' },
            h('strong', null, L('未应用且保留缺口的条目', 'Items not applied and kept as gaps')),
            ...applyPlan.blocked.filter((entry) => !entry.requiresAcknowledgement).map((entry, index) => h('p', { key: `blocked-${index}`, className: 'soulheart-source-copy' }, `${entry.label || entry.itemId}: ${reasonLabel(entry.reason)}`))) : null,
          h('div', { className: 'soulheart-actions' },
            !stale && conflicts.length > 0 ? actionButton(L('跳过冲突并重新预览', 'Skip conflicts and preview again'), skipApplyConflicts, { quiet: true }) : null,
            !stale && (needsAck && imported) ? actionButton(L('确认来源不可核对并重新预览', 'Acknowledge unavailable source and preview again'), acknowledgeApplySource, { quiet: true }) : null,
            !stale && applyPlan.readyToApply ? actionButton(L('确认应用（只写 I/H）', 'Confirm apply (I/H only)'), confirmApply) : null,
            stale ? (busy ? h('span', { className: 'soulheart-source-copy' }, L('正在重新预览…', 'Re-previewing…')) : actionButton(L('重新预览', 'Retry preview'), retryApplyPreview, { quiet: true })) : null,
            actionButton(L('取消预览', 'Cancel preview'), () => { void cancelPlan(applyPlan, clearApplyPreview); }, { quiet: true })));
      }
      function renderRollbackPlan() {
        if (!rollbackPlan) return null;
        return h('section', { className: 'soulheart-list-card', style: { marginTop: '12px' }, role: 'status' },
          h('h3', { className: 'soulheart-list-title' }, L('撤销预览（未写入）', 'Rollback preview (not written)')),
          h('p', { className: 'soulheart-source-copy' }, L('只撤销本次适配写入且仍保持原样的内容；后续独立新增、修改、F/J/C/A/G 与授权都不会被回滚。', 'Only unchanged content written by this adaptation is rolled back; later independent additions/edits, F/J/C/A/G and grants are not rolled back.')),
          ...(rollbackPlan.actions || []).map((entry, index) => h('p', { key: `rb-${index}`, className: 'soulheart-continuity-meta' }, `${entry.label || entry.itemId} · ${entry.type === 'noop' ? L('已不存在，无需操作', 'Already absent') : L('将撤销此次写入', 'Will undo this write')}${entry.reason ? ` · ${reasonLabel(entry.reason)}` : ''}`)),
          ...(rollbackPlan.preserved || []).map((entry, index) => h('p', { key: `rb-preserved-${index}`, className: 'soulheart-migration-note' }, `${entry.label || entry.itemId}: ${L('受到后续修改保护，将保留', 'Protected by later change; will be preserved')} (${entry.reason})`)),
          h('div', { className: 'soulheart-actions' },
            actionButton(L('确认撤销此次适配', 'Confirm rollback of this adaptation'), confirmRollback),
            actionButton(L('取消预览', 'Cancel preview'), () => { void cancelPlan(rollbackPlan, () => setRollbackPlan(null)); }, { quiet: true })));
      }
      function renderAdaptation(adaptation) {
        const hasApplied = (adaptation.effects || []).some((effect) => effect.status === 'applied');
        return h('article', { key: adaptation.adaptationId, className: 'soulheart-continuity-item' },
          h('div', { className: 'soulheart-continuity-item-head' },
            h('strong', null, adaptation.adaptationId), h('span', { className: 'soulheart-pill' }, adaptationStatusLabel(adaptation.status)),
            h('span', { className: 'soulheart-pill' }, `${L('条目', 'items')} ${(adaptation.effects || []).length} · ${L('保留模式', 'retention')} ${adaptation.retentionMode}`)),
          h('p', { className: 'soulheart-continuity-meta' }, `${L('快照', 'Snapshot')}: ${adaptation.snapshotId} · ${L('更新', 'Updated')}: ${formatDateTime(adaptation.updatedAt, lang)}`),
          h('p', { className: 'soulheart-continuity-meta' }, L('档案写入与模型切换分开记录：宿主没有自动切换模型。请自行在 DSH 选择目标适配器并回读实际标识。', 'Archive apply and model switch are recorded separately; the Host did not switch models. Select the target in DSH and read back the actual adapter.')),
          ...(adaptation.effects || []).map((effect, index) => h('p', { key: `${adaptation.adaptationId}-e-${index}`, className: 'soulheart-continuity-meta' },
            `${effect.label || effect.itemId} · ${effect.type} · ${effect.status}${effect.outcome ? ` · ${outcomeLabel(effect.outcome)}` : ''}${effect.rollback?.status ? ` · ${effect.rollback.status}` : ''}`)),
          (adaptation.blocked || []).length ? h('p', { className: 'soulheart-continuity-meta' }, `${L('未应用缺口', 'Not applied gaps')}: ${(adaptation.blocked || []).map((entry) => `${entry.label || entry.itemId}:${entry.reason}`).join('; ')}`) : null,
          (adaptation.subjectiveFeedback || []).length ? h('div', { className: 'soulheart-migration-note' },
            h('strong', null, L('主观反馈（不是事实、不作为证据）', 'Subjective feedback (not fact, not evidence)')),
            ...adaptation.subjectiveFeedback.map((entry) => h('p', { key: entry.id, className: 'soulheart-source-copy' }, `${entry.text} · ${L('归属', 'By')}: ${entry.author}`))) : null,
          h('div', { className: 'soulheart-actions' },
            ['interrupted', 'applying'].includes(adaptation.status) ? actionButton(L('继续中断的适配', 'Resume interrupted apply'), () => { void resumeAdaptation(adaptation); }) : null,
            hasApplied ? actionButton(L('预览撤销此次适配', 'Preview rollback of this adaptation'), () => { void previewRollback(adaptation); }, { quiet: true }) : null));
      }
      function renderComparison() {
        if (!latestReport || !latestAnalysis) return null;
        const report = latestReport;
        return h('div', { className: 'soulheart-list-card', style: { marginTop: '12px' } },
          h('h4', { className: 'soulheart-list-title' }, `${L('对照报告', 'Comparison report')}: ${report.scenario?.id || '—'} · ${report.mode === 'synthetic' ? L('合成测试（未调用真实模型）', 'Synthetic test (no real model called)') : report.mode}`),
          h('p', { className: 'soulheart-source-copy' }, `${L('状态', 'Status')}: ${latestAnalysis.comparisonStatus} · ${L('保留模式', 'Retention')}: ${retentionModeLabel(report.retentionMode || latestAnalysis.retentionMode)} · ${L('样本', 'Samples')} ${latestAnalysis.oldSampleCount}/${latestAnalysis.newSampleCount}`),
          latestAnalysis.retentionGuidance ? h('p', { className: 'soulheart-continuity-meta' }, `${L('保留策略导向', 'Retention guidance')}: ${retentionGuidanceLabel(latestAnalysis.retentionGuidance.action)} · ${L('仅为策略偏好，不是因果或质量判断', 'policy preference only, not a causal or quality judgment')}`) : null,
          h('p', { className: 'soulheart-continuity-meta' }, `${L('上下文摘要', 'Context digest')}: ${String(report.contextDigest || '').slice(0, 24)}… · ${L('冻结配置', 'Frozen config')}: ${String(report.configVersion || '').slice(0, 24)}…`),
          ...(report.adapters || []).map((adapter, index) => h('p', { key: `cmp-a-${index}`, className: 'soulheart-continuity-meta' },
            `${adapter.side === 'old' ? L('旧侧', 'Old') : L('新侧', 'New')} · ${adapter.declared?.sourceKind} · ${adapter.declared?.adapterId} (${adapter.declared?.modelId})${adapter.identifierMismatch ? ` · ${L('实际标识不一致', 'actual identifier mismatch')}: ${adapter.actual?.adapterId || 'unknown'}/${adapter.actual?.modelId || 'unknown'}` : ''}`)),
          h('p', { className: 'soulheart-continuity-meta' }, `${L('总览', 'Summary')}: ${L('未变', 'unchanged')} ${latestAnalysis.summary?.unchanged ?? 0} · ${L('差异', 'differences')} ${latestAnalysis.summary?.differences ?? 0} · ${L('能力差异', 'capability differences')} ${latestAnalysis.summary?.capabilityDifferences ?? 0} · ${L('矛盾', 'contradictions')} ${latestAnalysis.summary?.contradictions ?? 0} · ${L('缺证项', 'missing')} ${latestAnalysis.summary?.missingDimensions ?? 0}`),
          ...(latestAnalysis.dimensions || []).map((dimension) => h('p', { key: dimension.dimension, className: 'soulheart-continuity-meta' },
            `${dimension.label?.[lang] || dimension.dimension}: ${dimensionStatusLabel(dimension.status)} · ${L('旧', 'old')} ${shortValue(dimension.oldValue)} → ${L('新', 'new')} ${shortValue(dimension.newValue)}`)),
          (latestAnalysis.capabilityDifferences || []).length ? h('p', { className: 'soulheart-continuity-meta' }, `${L('模型能力字段单列', 'Declared capabilities separately')}: ${latestAnalysis.capabilityDifferences.map((entry) => `${shortValue(entry.oldValue)} → ${shortValue(entry.newValue)}`).join('; ')}`) : null,
          (latestAnalysis.naturalVariation || []).length ? h('p', { className: 'soulheart-continuity-meta' }, `${L('自然波动', 'Natural variation')}: ${latestAnalysis.naturalVariation.map((entry) => entry.dimension).join(', ')}`) : null,
          (latestAnalysis.unknowns || []).length ? h('p', { className: 'soulheart-continuity-meta' }, `${L('未知/无法判断', 'Unknown')}: ${latestAnalysis.unknowns.map((entry) => `${entry.dimension}:${entry.reasonCode}`).join('; ')}`) : null,
          (latestAnalysis.missingEvidence || []).length ? h('p', { className: 'soulheart-continuity-meta' }, `${L('缺证', 'Missing evidence')}: ${latestAnalysis.missingEvidence.map((entry) => `${entry.dimension}:${entry.reasonCode}`).join('; ')}`) : null,
          (latestAnalysis.contradictions || []).length ? h('p', { className: 'soulheart-continuity-meta' }, `${L('矛盾', 'Contradictions')}: ${latestAnalysis.contradictions.map((entry) => entry.dimension).join(', ')}`) : null,
          (latestAnalysis.subjectiveFeedback || []).length ? h('div', { className: 'soulheart-migration-note' },
            h('strong', null, L('主观反馈（不升级为事实）', 'Subjective feedback (not promoted to fact)')),
            ...latestAnalysis.subjectiveFeedback.map((entry, index) => h('p', { key: `subj-${index}`, className: 'soulheart-source-copy' }, `${entry.side} · ${entry.text}`))) : null,
          h('p', { className: 'soulheart-footnote' }, L('差异只针对这个冻结场景与授权上下文；没有单一相似率裁定“是否还是同一个人”。单次观察不等于稳定漂移。', 'Differences are scoped only to this frozen scenario and authorized context; no single similarity score decides whether this is the same individual. One observation does not establish stable drift.')));
      }

      const sectionHead = (title, subtitle = null) => h('div', { className: 'soulheart-section-head', style: { marginTop: '18px' } },
        h('h3', { className: 'soulheart-source-title' }, title),
        subtitle ? h('p', { className: 'soulheart-source-copy' }, subtitle) : null);
      const fields = [];
      fields.push(h('section', { key: 'quick-preview', className: 'soulheart-source-card', style: { marginTop: '14px' } },
        h('h3', { className: 'soulheart-source-title' }, L('自然语言快捷预览', 'Natural-language quick preview')),
        h('p', { className: 'soulheart-source-copy' }, L('只在本机识别“留一份现在的样子”“看看迁移差异”“撤销刚才的适配”三个意图；不调用模型、不授予任何授权，确认仍使用各预览里的显式按钮。', 'Recognises three intents locally: keep a copy of who she is now, view migration differences and undo the last adaptation. No model call and no authorization granted; confirmation still uses the explicit preview buttons.')),
        h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-quick-text' }, L('快捷语句', 'Quick phrase')),
        h('div', { className: 'soulheart-actions', style: { marginTop: 0 } },
          h('input', { id: 'continuity-quick-text', className: 'soulheart-input', value: quickText, onChange: (event) => setQuickText(event.target.value), maxLength: 400, placeholder: L('例如：帮她留一份现在的样子', 'e.g. Keep a copy of who she is now') }),
          actionButton(L('解析并预览', 'Interpret and preview'), () => { void runQuickPreview(); }, { quiet: true })),
        h('p', { className: 'soulheart-source-footnote' }, L('示例：帮她留一份现在的样子 · 换模型前先让我看看差异 · 撤销刚才的适配', 'Examples: keep a copy of who she is now · show me the differences before changing models · undo the adaptation I just applied'))));
      fields.push(h('section', { key: 'baseline-save', className: 'soulheart-source-card', style: { marginTop: '14px' } },
        h('h3', { className: 'soulheart-source-title' }, L('1. 保存当前个体档案（默认不采集）', '1. Save the current individual archive (no collection by default)')),
        h('p', { className: 'soulheart-source-copy' }, L('每一类目的单独授权。预览不写盘；确认才保存。I/H 原配置在保存档案时不会被改写。', 'Each purpose is authorized separately. Previews write nothing; only confirmation saves. Saving the archive does not rewrite I/H originals.')),
        h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-individual-label' }, L('档案名称', 'Profile name')),
        h('input', { id: 'continuity-individual-label', className: 'soulheart-input', value: individualLabel, onChange: (event) => setIndividualLabel(event.target.value), maxLength: 120, placeholder: L('例如：我的连续性档案', 'e.g. My continuity profile') }),
        h('div', { role: 'group', 'aria-label': L('独立授权', 'Separate authorizations') },
          ...Object.keys(authorize).map((key) => check(authorize[key], (checked) => setAuthorize({ ...authorize, [key]: checked }), `${authLabel(key)}${key === 'read' ? L('（只读取所选模块）', ' (read selected modules only)') : key === 'sample' ? L('（保存所选条目）', ' (save selected items)') : key === 'export' ? L('（导出与携带副本）', ' (export/copy)') : key === 'sendToModel' ? L('（对照/上下文）', ' (compare/context)') : L('（写入 I/H）', ' (write I/H)')}`, false, key))),
        h('div', { role: 'group', 'aria-label': L('选择读取的来源模块', 'Choose source modules to read') },
          check(sourceGroups.I, (checked) => setSourceGroups({ ...sourceGroups, I: checked }), L('I 人设来源、偏好（需读取授权）', 'I persona sources and preferences (read authorization required)')),
          check(sourceGroups.H, (checked) => setSourceGroups({ ...sourceGroups, H: checked }), L('H 已确认记忆（需读取与当前受众过滤）', 'H confirmed memories (read authorization and current audience filtering required)'))),
        h('h4', { className: 'soulheart-list-title', style: { marginTop: '14px' } }, L('手动提供样本（不扫描历史文件夹）', 'Provide samples manually (no history-folder scanning)')),
        h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-manual-group' }, L('分组', 'Group')),
        h('select', { id: 'continuity-manual-group', className: 'soulheart-input', value: manualGroup, onChange: (event) => setManualGroup(event.target.value) }, ...groupOptions.map((group) => h('option', { key: group, value: group }, groupLabel(group)))),
        h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-manual-key' }, L('查找键（可选，例如 first-conversation）', 'Lookup key (optional, e.g. first-conversation)')),
        h('input', { id: 'continuity-manual-key', className: 'soulheart-input', value: manualKey, onChange: (event) => setManualKey(event.target.value), maxLength: 120 }),
        h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-manual-kind' }, L('记录类型（原话/概括/补述不能混同）', 'Record kind (verbatim/summary/reconstruction are distinct)')),
        h('select', { id: 'continuity-manual-kind', className: 'soulheart-input', value: manualKind, onChange: (event) => setManualKind(event.target.value) }, ...['verbatim', 'summary', 'reconstructed'].map((kind) => h('option', { key: kind, value: kind }, sampleKindLabel(kind)))),
        h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-manual-subject' }, L('归属主体', 'Subject')),
        h('select', { id: 'continuity-manual-subject', className: 'soulheart-input', value: manualSubject, onChange: (event) => setManualSubject(event.target.value) }, ...['user', 'agent', 'shared', 'other'].map((subject) => h('option', { key: subject, value: subject }, subjectLabel(subject)))),
        h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-manual-text' }, L('样本内容', 'Sample text')),
        h('textarea', { id: 'continuity-manual-text', className: 'soulheart-input soulheart-routine-textarea', value: manualText, onChange: (event) => setManualText(event.target.value), maxLength: 20000, placeholder: L('只填写你愿意纳入档案的内容；模型、提示版本与采样条件未知时标为 unknown。', 'Only enter content you want in the archive; unknown model, prompt version and sampling conditions are marked unknown.') }),
        h('div', { className: 'soulheart-actions' },
          actionButton(L('添加到手动样本', 'Add manual sample'), addManualItem, { quiet: true, disabled: !manualText.trim() }),
          actionButton(L('预览保存', 'Preview save'), () => { void previewBaseline(); }, { disabled: !scope })), 
        manualItems.length > 0 ? h('div', { className: 'soulheart-continuity-grid' }, ...manualItems.map((item, index) => h('div', { key: `manual-${index}`, className: 'soulheart-continuity-item' },
          h('div', { className: 'soulheart-continuity-item-head' }, h('span', { className: 'soulheart-pill' }, groupLabel(item.group)), h('span', { className: 'soulheart-pill' }, sampleKindLabel(item.sampleKind)), h('span', { className: 'soulheart-pill' }, subjectLabel(item.subject))),
          h('p', { className: 'soulheart-continuity-text' }, item.text),
          actionButton(L('移除此样本', 'Remove this sample'), () => setManualItems(manualItems.filter((_entry, entryIndex) => entryIndex !== index)), { quiet: true })))) : null,
        h('h4', { className: 'soulheart-list-title', style: { marginTop: '14px' } }, L('可选关系时间线（只记录你明确提供的内容）', 'Optional relationship timeline (only entries you provide)')),
        check(timelineEnabled, setTimelineEnabled, L('启用可选关系时间线（预览和快照会携带这些条目）', 'Enable the optional relationship timeline (previews and snapshots carry these entries)'), false, null, 'continuity-timeline-enabled'),
        h('div', { className: 'soulheart-continuity-grid soulheart-continuity-timeline', style: { marginTop: '8px' } },
          h('div', null,
            h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-timeline-label' }, L('时间线条目', 'Timeline entry')),
            h('input', { id: 'continuity-timeline-label', className: 'soulheart-input', value: timelineLabel, onChange: (event) => setTimelineLabel(event.target.value), maxLength: 500, placeholder: L('例如：第一次一起看海', 'e.g. First time watching the sea together') })),
          h('div', null,
            h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-timeline-subject' }, L('主体', 'Subject')),
            h('select', { id: 'continuity-timeline-subject', className: 'soulheart-input', value: timelineSubject, onChange: (event) => setTimelineSubject(event.target.value) },
              ...['user', 'agent', 'shared', 'other'].map((subject) => h('option', { key: subject, value: subject }, subjectLabel(subject))))),
          h('div', null,
            h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-timeline-at' }, L('时间（可选；留空记为 unknown）', 'Time (optional; blank becomes unknown)')),
            h('input', { id: 'continuity-timeline-at', type: 'datetime-local', className: 'soulheart-input', value: timelineAt, onChange: (event) => setTimelineAt(event.target.value) })),
          h('div', null,
            h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-timeline-source' }, L('来源（例如 manual）', 'Source (e.g. manual)')),
            h('input', { id: 'continuity-timeline-source', className: 'soulheart-input', value: timelineSource, onChange: (event) => setTimelineSource(event.target.value), maxLength: 200 }))),
        h('div', { className: 'soulheart-actions' },
          actionButton(L('添加到时间线', 'Add timeline entry'), addTimelineEntry, { quiet: true, disabled: !timelineEnabled || !timelineLabel.trim() })),
        !timelineEnabled && timelineEntries.length > 0 ? h('p', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, L('时间线尚未启用，这些草稿不会写入档案；请启用后再预览保存。', 'The timeline is not enabled; these drafts will not be written. Enable it before previewing a save.')) : null,
        timelineEntries.length > 0 ? h('div', { className: 'soulheart-continuity-grid' }, ...timelineEntries.map((entry, index) => h('div', { key: `timeline-entry-${index}`, className: 'soulheart-continuity-item' },
          h('p', { className: 'soulheart-continuity-text' }, entry.label),
          h('p', { className: 'soulheart-continuity-meta' }, `${L('主体', 'Subject')}: ${subjectLabel(entry.subject)} · ${L('时间', 'Time')}: ${entry.at || 'unknown'} · ${L('来源', 'Source')}: ${entry.source || 'manual'}`),
          actionButton(L('移除时间线条目', 'Remove timeline entry'), () => setTimelineEntries(timelineEntries.filter((_entry, entryIndex) => entryIndex !== index)), { quiet: true })))) : null,
        baselinePlan ? h('section', { className: 'soulheart-list-card', style: { marginTop: '12px' }, role: 'status' },
          h('h4', { className: 'soulheart-list-title' }, L('保存预览（尚未写入）', 'Save preview (not written yet)')),
          h('p', { className: 'soulheart-source-copy' }, `${baselinePlan.individualLabel} · ${L('将创建', 'will create')} v${baselinePlan.version} · ${L('已选', 'selected')} ${includedPreviewCount} / ${baselinePlan.itemCount}`),
          !baselinePlan.applyReady ? h('p', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, L('尚未授权采样/保存。请勾选“采样/保存”并重新预览后再确认。', 'Sampling/save is not authorized. Check “Sample/save” and preview again before confirming.')) : null,
          baselinePlan.timelineEnabled ? h('div', { className: 'soulheart-migration-note' },
            h('strong', null, L(`关系时间线（可选，已启用）：${(baselinePlan.timeline || []).length} 条`, `Optional relationship timeline (enabled): ${(baselinePlan.timeline || []).length} entries`)),
            ...(baselinePlan.timeline || []).map((entry, index) => h('p', { key: `plan-timeline-${index}`, className: 'soulheart-continuity-meta' }, `${entry.label} · ${subjectLabel(entry.subject)} · ${entry.at || 'unknown'} · ${L('来源', 'Source')}: ${entry.source || 'manual'}`))) : null,
          ...baselinePlan.items.map((item) => h('label', { key: item.id, className: 'soulheart-check-row' },
            h('input', { type: 'checkbox', checked: !excludedIds.includes(item.id), onChange: (event) => toggleExcluded(item.id, event.target.checked) }),
            h('span', null, h('strong', null, item.label), ` · ${groupLabel(item.group)} · ${sampleKindLabel(item.sampleKind)} · ${subjectLabel(item.subject)} · ${item.current?.text || ''}`))),
          h('div', { className: 'soulheart-actions' },
            actionButton(`${L('确认保存', 'Confirm save')} (${includedPreviewCount})`, confirmBaseline, { disabled: !baselinePlan.applyReady || includedPreviewCount === 0 }),
            actionButton(L('取消预览', 'Cancel preview'), () => { void cancelPlan(baselinePlan, () => { setBaselinePlan(null); setExcludedIds([]); }); }, { quiet: true }))) : null));

      fields.push(h('section', { key: 'baseline-view', className: 'soulheart-source-card', style: { marginTop: '14px' } },
        h('h3', { className: 'soulheart-source-title' }, L('2. 当前档案与逐项维护', '2. Current archive and item controls')),
        !view ? h('p', { className: 'soulheart-source-copy' }, L('正在读取本地连续性状态…', 'Loading local continuity state…')) : null,
        view && view.baselines.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('还没有确认保存的个体档案。先在上方勾选授权并预览保存。', 'No confirmed individual archive yet. Choose authorizations above and preview a save first.')) : null,
        baseline ? h('div', null,
          h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-baseline-select' }, L('档案版本', 'Archive version')),
          h('select', { id: 'continuity-baseline-select', className: 'soulheart-input', value: selectedBaselineKey, onChange: (event) => setSelectedBaselineId(event.target.value) }, ...view.baselines.map((entry) => h('option', { key: entry.id, value: entry.id }, `${entry.label} · v${entry.version}${entry.status === 'withdrawn' ? ` (${L('已撤回', 'withdrawn')})` : ''}`))),
          h('p', { className: 'soulheart-continuity-meta' }, `${baseline.label} · v${baseline.version} · ${baseline.itemCount} ${L('项', 'items')} · ${L('确认', 'confirmed')} ${formatDateTime(baseline.confirmedAt, lang)} · ${L('修订', 'revision')} ${baseline.revision}`),
          h('p', { className: 'soulheart-continuity-meta' }, Object.keys(baseline.authorizations || {}).map((key) => `${authLabel(key)}: ${baseline.authorizations[key] ? L('已授权', 'allowed') : L('未授权', 'not granted')}`).join(' · ')),
          baseline.timelineEnabled ? h('div', null,
            h('p', { className: 'soulheart-continuity-meta' }, L(`关系时间线可选启用，共 ${baseline.timeline?.length || 0} 条；仅显示已记录且经选择的来源。`, `Optional relationship timeline enabled with ${baseline.timeline?.length || 0} entries; only selected recorded sources.`)),
            ...(baseline.timeline || []).map((entry) => h('p', { key: `baseline-timeline-${entry.id || entry.label}`, className: 'soulheart-continuity-meta' }, `${entry.label} · ${subjectLabel(entry.subject)} · ${entry.at || 'unknown'} · ${L('来源', 'Source')}: ${entry.source || 'manual'}`))) : null,
          baseline.items.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('此档案没有条目。', 'This archive has no items.')) : null,
          ...baseline.items.map(renderBaselineItem), renderItemPlan()) : null,
        view && view.snapshots.length > 0 && !baseline ? h('p', { className: 'soulheart-source-copy' }, L('只存在导入档案；可在下方快照区预览应用。', 'Only imported snapshots exist; preview apply in the snapshot section below.')) : null));

      fields.push(h('section', { key: 'growth-view', className: 'soulheart-source-card', style: { marginTop: '14px' } },
        h('h3', { className: 'soulheart-source-title' }, L('3. 成长候选与证据（默认不改 I）', '3. Growth candidates and evidence (no automatic I change)')),
        h('p', { className: 'soulheart-source-copy' }, L('Agent 可通过本机工具提出、修改或放弃自己的候选；用户在本页确认、驳回、暂缓或锁定。确认后的变化保留前后版本，证据撤回或变化会使其待复核并停止用作适配依据。', 'The Agent can propose, revise or abandon its own candidates through local tools; the user accepts, rejects, defers or locks here. Confirmed changes keep before/after versions; withdrawn or changed evidence makes a candidate pending review and stops its use as an apply basis.')),
        !baseline ? h('p', { className: 'soulheart-source-copy' }, L('请先保存或选择一个档案。', 'Save or select an archive first.')) : null,
        baseline && baselineCandidates.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('这个档案还没有成长候选。', 'No growth candidates for this archive yet.')) : null,
        ...baselineCandidates.map(renderGrowthCandidate),
        growthPlan ? h('div', { className: 'soulheart-migration-note', role: 'status' },
          h('strong', null, `${L('待确认决定', 'Pending decision')}: ${decisionLabel(growthPlan.decision)}`),
          h('p', { className: 'soulheart-source-copy' }, `${growthPlan.previousText || '—'} → ${growthPlan.proposedText}`),
          h('p', { className: 'soulheart-source-copy' }, growthPlan.rationale || '—'),
          growthPlan.requiresLockedConfirmation ? check(confirmLocked, setConfirmLocked, L('我明确确认修改锁定的核心/边界内容', 'I explicitly confirm changing locked core/boundary content')) : null,
          h('div', { className: 'soulheart-actions' },
            actionButton(`${L('确认', 'Confirm')} ${decisionLabel(growthPlan.decision)}`, confirmGrowthDecision, { disabled: growthPlan.requiresLockedConfirmation && !confirmLocked }),
            actionButton(L('取消预览', 'Cancel preview'), () => { void cancelPlan(growthPlan, () => { setGrowthPlan(null); setConfirmLocked(false); }); }, { quiet: true }))) : null));

      fields.push(h('section', { key: 'marks-view', className: 'soulheart-source-card', style: { marginTop: '14px' } },
        h('h3', { className: 'soulheart-source-title' }, L('4. 纪念标记（原记录不变）', '4. Anniversary markers (original record stays)')),
        h('p', { className: 'soulheart-source-copy' }, L('双方都可以提议或决定标记；取消标记只改变覆盖层，不删除原始记录。', 'Both sides can propose or decide markers; cancelling changes only the overlay and never deletes the original record.')),
        baseline ? h('div', { className: 'soulheart-continuity-grid' },
          h('div', null,
            h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-mark-record' }, L('原始记录', 'Original record')),
            h('select', { id: 'continuity-mark-record', className: 'soulheart-input', value: markRecordId, onChange: (event) => setMarkRecordId(event.target.value) }, ...activeItems.map((item) => h('option', { key: item.id, value: item.id }, `${item.label} · ${groupLabel(item.group)}`))),
            h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-mark-label' }, L('标记名称', 'Marker label')),
            h('input', { id: 'continuity-mark-label', className: 'soulheart-input', value: markLabel, onChange: (event) => setMarkLabel(event.target.value), maxLength: 200 }),
            h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-mark-date' }, L('日期（可写 MM-DD 或说明未知）', 'Date (MM-DD or state unknown)')),
            h('input', { id: 'continuity-mark-date', className: 'soulheart-input', value: markDate, onChange: (event) => setMarkDate(event.target.value), maxLength: 80 }),
            h('div', { className: 'soulheart-actions' }, actionButton(L('提议纪念标记', 'Propose marker'), () => { void proposeMark(); }, { quiet: true, disabled: activeItems.length === 0 }))),
          h('div', null,
            h('h4', { className: 'soulheart-list-title' }, L('标记', 'Markers')),
            baselineMarks.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('暂无标记。', 'No markers yet.')) : null,
            ...baselineMarks.map(renderMark))) : h('p', { className: 'soulheart-source-copy' }, L('请先保存或选择一个档案。', 'Save or select an archive first.'))));

      fields.push(h('section', { key: 'snapshot-view', className: 'soulheart-source-card', style: { marginTop: '14px' } },
        h('h3', { className: 'soulheart-source-title' }, L('5. 快照、开放导出与迁移', '5. Snapshots, open export and migration')),
        h('p', { className: 'soulheart-source-copy' }, L('快照是可携带清单与完整性摘要，不等于已应用。默认只引用；只有你明确允许导出并勾选携带副本时，选中条目才带副本，模块引用永不默认复制。', 'A snapshot is a portable list plus integrity digest, not an apply. Local references are the default; selected item copies are carried only when export use is authorized and you opt in. Module references are never copied by default.')),
        baseline ? h('div', null,
          h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-snapshot-title' }, L('快照标题（可选）', 'Snapshot title (optional)')),
          h('input', { id: 'continuity-snapshot-title', className: 'soulheart-input', value: snapshotTitle, onChange: (event) => setSnapshotTitle(event.target.value), maxLength: 200 }),
          check(includeCopies, setIncludeCopies, L('允许在快照中携带所选条目的副本（需基线导出授权）', 'Carry copies of selected items in the snapshot (requires baseline export authorization)'), !baseline.authorizations?.export),
          h('div', { role: 'group', 'aria-label': L('附带模块本地引用', 'Include module local references') },
            h('span', { className: 'soulheart-field-label' }, L('附带模块本地引用（只引用不复制，需读取授权）', 'Include module local references (reference only, no copy; read authorization required)')),
            ...['F', 'J', 'C', 'life'].map((module) => check(refModules[module], (checked) => setRefModules({ ...refModules, [module]: checked }), module === 'life' ? L('自主生活记录（安全字段）', 'Life records (safe fields)') : `${module} ${L('模块记录', 'module records')}`, false, module))),
          h('div', { className: 'soulheart-actions' }, actionButton(L('预览快照', 'Preview snapshot'), () => { void previewSnapshot(); }, { disabled: !baseline.authorizations?.export && includeCopies })),
          baseline.authorizations?.export !== true ? h('p', { className: 'soulheart-card-help' }, L('当前基线未授权导出。快照可只做本地引用且不能导出；若要跨设备迁移，请重新保存基线并勾选“导出/携带副本”。', 'This baseline did not authorize export. A snapshot can still be local-reference-only, but cannot be exported; re-save with “Export/copy” to migrate across devices.')) : null,
          snapshotPlan ? h('div', { className: 'soulheart-migration-note', role: 'status' },
            h('strong', null, L('快照预览（未确认）', 'Snapshot preview (unconfirmed)')),
            h('p', { className: 'soulheart-source-copy' }, `${snapshotPlan.snapshot?.title || '—'} · ${snapshotPlan.itemCount} ${L('项', 'items')} · ${snapshotPlan.copyCount} ${L('副本', 'copies')} · ${snapshotPlan.referenceCount} ${L('本地引用', 'local references')} · ${L('完整性', 'integrity')} ${String(snapshotPlan.integrity || '').slice(0, 20)}…`),
            (snapshotPlan.moduleReferences || []).length ? h('p', { className: 'soulheart-continuity-meta' }, `${L('模块引用', 'Module references')}: ${snapshotPlan.moduleReferences.map((entry) => `${entry.module}/${entry.label || entry.originId}${entry.copied ? ` (${L('已携带副本', 'copied')})` : ` (${L('未携带', 'not copied')})`}`).join(' · ')}`) : null,
            (snapshotPlan.warnings || []).length ? h('p', { className: 'soulheart-continuity-meta' }, `${L('提示', 'Warnings')}: ${snapshotPlan.warnings.join(', ')}`) : null,
            h('div', { className: 'soulheart-actions' }, actionButton(L('确认保存快照', 'Confirm snapshot'), confirmSnapshot), actionButton(L('取消预览', 'Cancel preview'), () => { void cancelPlan(snapshotPlan, () => setSnapshotPlan(null)); }, { quiet: true }))) : null) : h('p', { className: 'soulheart-source-copy' }, L('请先保存或选择一个档案。', 'Save or select an archive first.')),
        view?.snapshots?.length ? h('div', { style: { marginTop: '12px' } }, ...view.snapshots.map(renderSnapshot)) : null,
        h('div', { className: 'soulheart-actions' },
          actionButton(L('应急恢复：使用最后确认快照', 'Emergency recovery: use last confirmed snapshot'), () => { void previewRecovery(); }, { quiet: true })),
        renderApplyPlan(),
        h('div', { className: 'soulheart-two-col', style: { marginTop: '12px' } },
          h('div', null,
            h('h4', { className: 'soulheart-list-title' }, L('导入外部档案（隔离）', 'Import external profile (quarantine)')),
            h('p', { className: 'soulheart-source-copy' }, L('选择开放 JSON 导出文件。在空白档案中导入只保存隔离快照；来源无法核对，应用前仍需逐项明确确认。', 'Choose an exported open JSON file. Importing into a blank profile only saves a quarantined snapshot; the source cannot be verified and each item still requires explicit acknowledgement before apply.')),
            h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-import-file' }, L('开放格式 JSON 文件', 'Open-format JSON file')),
            h('input', { id: 'continuity-import-file', type: 'file', accept: '.json,application/json', className: 'soulheart-file-input', onChange: (event) => { void handleImportFile(event); } }),
            importFileName ? h('p', { className: 'soulheart-file-selected' }, `${L('已选择文件', 'Selected file')}: ${importFileName}`) : null,
            h('div', { className: 'soulheart-actions' }, actionButton(L('预览导入', 'Preview import'), () => { void previewImport(); }, { quiet: true, disabled: !importDocument })),
            importPreview ? h('div', { className: 'soulheart-migration-note', role: 'status' },
              h('strong', null, L('导入预览（隔离）', 'Import preview (quarantine)')),
              h('p', { className: 'soulheart-source-copy' }, `${importPreview.snapshot?.title || '—'} · ${importPreview.copyCount} ${L('副本', 'copies')} · ${importPreview.referenceCount} ${L('未携带/引用', 'uncopied/reference')}`),
              (importPreview.gaps || []).length ? h('p', { className: 'soulheart-continuity-meta' }, `${L('缺口', 'Gaps')}: ${importPreview.gaps.map((entry) => entry.code).join(', ')}`) : null,
              check(importAck, setImportAck, L('我确认来源无法核对；导入只进入隔离区，后续应用仍需逐项确认', 'I acknowledge the source cannot be verified; import stays quarantined and later apply requires item acknowledgement')),
              h('div', { className: 'soulheart-actions' },
                actionButton(L('确认导入隔离区', 'Confirm import into quarantine'), confirmImport, { disabled: !importAck }),
                actionButton(L('取消预览', 'Cancel preview'), () => { void cancelPlan(importPreview, () => setImportPreview(null)); }, { quiet: true }))) : null))));

      fields.push(h('section', { key: 'adaptation-view', className: 'soulheart-source-card', style: { marginTop: '14px' } },
        h('h3', { className: 'soulheart-source-title' }, L('6. 适配记录与撤销', '6. Adaptation records and rollback')),
        h('p', { className: 'soulheart-source-copy' }, L('应用当前只在支持的 I 人设/偏好与 H 记忆入口写入；F 日记、J 学习笔记、C 双主体状态与生活记录只作为按需引用，不迁移 A/G 授权或任何执行权限。模型切换由宿主/用户单独完成。', 'Apply writes only through supported I persona/preferences and H memory entries. F diary, J notes, C dual-subject state and life records are optional references; A/G authorizations and execution permissions are never migrated. Model switching is separate.')),
        view?.adaptations?.length ? h('div', null, ...view.adaptations.map(renderAdaptation)) : h('p', { className: 'soulheart-source-copy' }, L('尚无适配记录。', 'No adaptation records yet.')),
        renderRollbackPlan()));

      fields.push(h('section', { key: 'comparison-view', className: 'soulheart-source-card', style: { marginTop: '14px' } },
        h('h3', { className: 'soulheart-source-title' }, L('7. 迁移前后对照（合成测试，不调用真实模型）', '7. Before/after comparison (synthetic test, no real model call)')),
        h('p', { className: 'soulheart-source-copy' }, L('同一冻结场景、同一授权上下文、两个显式标注的本地合成适配器；先重复观察同侧样本再判断。这里没有单一相似率，也不会把行为差异推断成模型能力或性格原因。真实模型效果未验证。', 'Same frozen scenario, same authorized context, two explicitly labelled local synthetic adapters; observe repeated same-side samples first. No single similarity score; behavioural differences are not inferred to be model-capability or personality causes. Real-model effects remain unverified.')),
        !baseline ? h('p', { className: 'soulheart-source-copy' }, L('先保存或选择一个档案。', 'Save or select an archive first.')) : null,
        baseline && !baseline.authorizations?.sendToModel ? h('p', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, L('当前基线未授权发送给模型/对照；重新保存并勾选该授权后才能运行对照。', 'This baseline did not authorize sending to a model/comparison; re-save with that authorization before running a comparison.')) : null,
        h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-compare-prompt' }, L('冻结场景', 'Frozen scenario prompt')),
        h('textarea', { id: 'continuity-compare-prompt', className: 'soulheart-input soulheart-routine-textarea', value: comparisonPrompt, onChange: (event) => setComparisonPrompt(event.target.value), maxLength: 4000 }),
        h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-compare-samples' }, L('每侧样本数', 'Samples per side')),
        h('select', { id: 'continuity-compare-samples', className: 'soulheart-input', value: sampleCount, onChange: (event) => setSampleCount(event.target.value) },
          ...['1', '2', '3'].map((value) => h('option', { key: value, value }, `${value} ${L('次（1 次不推断稳定漂移）', 'run(s); 1 does not establish stable drift)')}`))),
        h('label', { className: 'soulheart-field-label', htmlFor: 'continuity-compare-retention' }, L('保留模式', 'Retention mode')),
        h('select', { id: 'continuity-compare-retention', className: 'soulheart-input', value: retentionMode, onChange: (event) => setRetentionMode(event.target.value) },
          ...['natural', 'balanced', 'strict'].map((value) => h('option', { key: value, value }, L({ natural: '更自然适应', balanced: '平衡', strict: '更严格保留' }[value], { natural: 'More natural adaptation', balanced: 'Balanced', strict: 'Stricter preservation' }[value])))),
        h('div', { className: 'soulheart-actions' }, actionButton(L('运行本地合成对照', 'Run local synthetic comparison'), () => { void runSyntheticComparison(); }, { disabled: !baseline || !baseline.authorizations?.sendToModel })),
        renderComparison()));

      if (exportPreview) {
        fields.push(h('section', { key: 'export-view', className: 'soulheart-source-card', style: { marginTop: '14px' } },
          h('h3', { className: 'soulheart-source-title' }, L('开放导出（已生成，未上传）', 'Open export (generated, not uploaded)')),
          h('p', { className: 'soulheart-source-copy' }, L(`${exportPreview.copyCount} 个副本已携带；未导出的引用、缺失数据、恢复依赖与独立恢复说明见下。离线副本无法远程擦除。`, `${exportPreview.copyCount} copies carried; unexported references, missing data, recovery dependencies and independent recovery notes are below. Offline copies cannot be remotely erased.`)),
          h('div', { className: 'soulheart-actions' },
            actionButton(L('保存 JSON', 'Save JSON'), () => { void downloadText(exportPreview.filenameJson, exportPreview.json, 'application/json'); }, { quiet: true }),
            actionButton(L('保存可读 Markdown', 'Save readable Markdown'), () => { void downloadText(exportPreview.filenameMarkdown, exportPreview.readable, 'text/markdown'); }, { quiet: true })),
          h('pre', { className: 'soulheart-continuity-pre' }, exportPreview.readable)));
      }

      return h('div', { role: 'tabpanel', id: 'soulheart-tab-continuity', 'aria-labelledby': 'soulheart-tab-button-continuity' },
        h('div', { className: 'soulheart-section-head', style: { marginTop: '24px' } },
          h('h2', { className: 'soulheart-section-title' }, L('个体连续性', 'Individual continuity')),
          h('p', { className: 'soulheart-section-sub' }, L('保存的是经你选择的当前个体档案与证据，不是所有聊天记录。默认不采集、不自动注入；应用只写支持的 I/H 入口，模型、心跳、主动沟通与工具授权不随迁移激活。', 'What is saved is the current individual archive and evidence you select, not all chats. Nothing is collected or injected by default; apply writes only supported I/H entries, and model, heartbeat, proactive messaging and tool grants are never activated by migration.'))),
        error ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'soulheart-message soulheart-message-ok', role: 'status', 'aria-live': 'polite' }, notice) : null,
        h('p', { className: 'soulheart-source-footnote', role: 'status' }, scope
          ? L(`Host 下发作用域：${scope.workspaceId} / ${scope.sessionId}`, `Host-issued scope: ${scope.workspaceId} / ${scope.sessionId}`)
          : L('当前没有 Host 下发的工作区/会话作用域；只读说明可见，所有写入均禁用。', 'No Host-issued workspace/session scope is available; only read-only guidance is shown and every write is disabled.')),
        !scope ? h('div', { className: 'soulheart-migration-note', role: 'status' }, L('请先在 DSH 工作区/会话中打开 Soulheart。连续性不会猜测或到处扫描历史文件夹。', 'Open Soulheart in a DSH workspace/session first. Continuity does not guess or scan history folders.')) : null,
        scope ? fields : null);
    }

    function guideLocalized(value, lang) {
      if (value === null || value === undefined) return '';
      if (typeof value === 'string') return value;
      if (typeof value === 'object') return value[lang] ?? value.zh ?? value.en ?? JSON.stringify(value);
      return String(value);
    }

    function guideItemStatus(status, lang) {
      const labels = lang === 'zh'
        ? { pending: '待执行', success: '已写入', failed: '失败', conflict: '冲突', 'needs-review': '待核对', executing: '执行中', reverted: '已回退', blocked: '已暂停' }
        : { pending: 'pending', success: 'written', failed: 'failed', conflict: 'conflict', 'needs-review': 'needs review', executing: 'executing', reverted: 'reverted', blocked: 'paused' };
      return labels[status] || status;
    }

    function guidePlanStatus(plan, lang) {
      const labels = lang === 'zh'
        ? { previewed: '待确认预览', applied: '已应用', failed: '未完成', partial: '部分完成', cancelled: '已取消', revoked: '已撤回本次许可', superseded: '已被新预览取代', rejected: '已拒绝', withdrawn: 'Agent 已撤回', expired: '已过期', undone: '已回退', 'partially-undone': '部分回退', invalidated: '已失效', executing: '执行中', 'needs-review': '待核对', 'pending-owner': '等待你决定' }
        : { previewed: 'Preview awaiting confirmation', applied: 'Applied', failed: 'Incomplete', partial: 'Partially applied', cancelled: 'Cancelled', revoked: 'Confirmation permission withdrawn', superseded: 'Replaced by a newer preview', rejected: 'Rejected', withdrawn: 'Withdrawn by Agent', expired: 'Expired', undone: 'Reverted', 'partially-undone': 'Partially reverted', invalidated: 'Invalidated', executing: 'Executing', 'needs-review': 'Needs review', 'pending-owner': 'Awaiting your decision' };
      return labels[plan.status] || plan.status;
    }

    function guideTargetSummary(item, lang) {
      const target = item.target || {};
      if (item.action === 'routine.set') return `${target.sleepAt || '?'}–${target.wakeAt || '?'} · ${target.timeZone || '?'}`;
      if (item.action === 'routine.migrate-legacy') return lang === 'zh' ? `旧作息复制到 A · ${target.timeZone || '?'}` : `Copy legacy routine to A · ${target.timeZone || '?'}`;
      if (item.action === 'persona.preference-add') return target.text || '';
      if (item.action === 'persona.source-add') return target.label || target.key || '';
      return '';
    }

    function guideDiffStatus(status, lang) {
      const labels = lang === 'zh'
        ? { new: '可新增', duplicate: '已存在，保留旧项', conflict: '冲突，不覆盖', unknown: '来源状态未知，不能套模板', ok: '可读', unauthorized: '未获准读取', 'not-found': '找不到', empty: '已确认空', 'read-failed': '读取失败', unknown: '未知', 'needs-review': '待核对' }
        : { new: 'Can add', duplicate: 'Already exists; keep old', conflict: 'Conflict; not overwriting', unknown: 'Unknown state; no template', ok: 'Readable', unauthorized: 'Not permitted', 'not-found': 'Not found', empty: 'Confirmed empty', 'read-failed': 'Read failed', 'needs-review': 'Needs review' };
      return labels[status] || status;
    }

    function GuidePlanBlock({
      plan, lang, busy, selectedIds, setSelectedIds, selectionDirty, advanced,
      onConfirm, onCancel, onRevoke, onReject, onRetry, onSelectPreview, onUndoPreview, onAccept,
    }) {
      const L = (zh, en) => (lang === 'zh' ? zh : en);
      const items = plan.items || [];
      const hasSuccess = items.some((item) => ['success', 'reverted'].includes(item.status));
      const unfinished = items.some((item) => ['failed', 'pending', 'conflict', 'needs-review'].includes(item.status));
      const canPreview = plan.status === 'previewed';
      const confirming = canPreview && plan.ready !== false && (plan.clarifications || []).length === 0;
      const agentPending = plan.status === 'pending-owner';
      return h('section', { className: 'soulheart-source-card', id: 'soulheart-guide-plan', 'aria-live': 'polite' },
        h('div', { className: 'soulheart-guide-head' },
          h('h3', { className: 'soulheart-source-title' }, guideLocalized(plan.title, lang) || L('方案预览', 'Plan preview')),
          h('span', { className: 'soulheart-guide-pill' }, guidePlanStatus(plan, lang))),
        plan.summary ? h('p', { className: 'soulheart-source-copy' }, guideLocalized(plan.summary, lang)) : null,
        plan.agentPreference ? h('p', { className: 'soulheart-source-copy' }, `${L('Agent 的偏好：', 'Agent preference: ')}${plan.agentPreference}`) : null,
        (plan.alternatives || []).length > 0 ? h('div', { className: 'soulheart-source-copy' },
          h('strong', null, L('替代方案：', 'Alternatives: ')),
          h('ul', { className: 'soulheart-list' }, plan.alternatives.map((entry, index) => h('li', { key: index }, entry)))) : null,
        items.length > 0 ? h('ul', { className: 'soulheart-list' }, items.map((item) => h('li', {
          key: item.id, id: `guide-plan-row-${item.id}`,
        },
          canPreview ? h('label', { className: 'soulheart-guide-inline', style: { display: 'flex' } },
            h('input', {
              type: 'checkbox', id: `guide-plan-item-${item.id}`, checked: selectedIds.includes(item.id), disabled: busy,
              onChange: (event) => {
                const checked = Boolean(event.target.checked);
                setSelectedIds((previous) => checked ? [...new Set([...previous, item.id])] : previous.filter((id) => id !== item.id));
              },
            }),
            h('span', null, `${guideLocalized(item.label, lang) || item.action} · ${guideTargetSummary(item, lang)} · ${guideItemStatus(item.status, lang)}`)) :
            h('span', null, `${guideLocalized(item.label, lang) || item.action} · ${guideTargetSummary(item, lang)} · ${guideItemStatus(item.status, lang)}`),
          item.error ? h('span', { className: 'soulheart-guide-pill' }, item.error) : null,
          advanced ? h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify({
            module: item.module, action: item.action, target: item.target, status: item.status,
            baseRevision: item.baseRevision, dependsOn: item.dependsOn, authorization: item.authorization, error: item.error, result: item.result,
          }, null, 2)) : null))) : null,
        (plan.blocked || []).length > 0 ? h('p', { className: 'soulheart-source-copy' },
          `${L('已暂停/阻断：', 'Paused/blocked: ')}${plan.blocked.map((entry) => `${entry.module || ''} ${entry.reason || entry.code || ''}`).join('；')}`) : null,
        (plan.retained || []).length > 0 && advanced ? h('p', { className: 'soulheart-source-copy' },
          `${L('保留项：', 'Retained: ')}${plan.retained.map((entry) => `${entry.module || ''} ${entry.reason || ''}`).join('；')}`) : null,
        (plan.unauthorized || []).length > 0 && advanced ? h('p', { className: 'soulheart-source-copy' },
          `${L('未授权项（不会随方案启用）：', 'Not authorized (not enabled by this plan): ')}${plan.unauthorized.map((entry) => entry.capability || entry.module).join('、')}`) : null,
        h('div', { className: 'soulheart-actions' },
          canPreview && !confirming ? h('span', { className: 'soulheart-guide-pill' }, L('先回答关键问题', 'Answer the key questions first')) : null,
          canPreview && selectionDirty ? h('button', {
            type: 'button', id: 'guide-plan-select', className: 'soulheart-button', disabled: busy || selectedIds.length === 0,
            onClick: () => onSelectPreview(plan.planId, selectedIds),
          }, L('更新所选预览', 'Preview selected items')) : null,
          confirming ? h('button', {
            type: 'button', id: 'guide-plan-confirm', className: 'soulheart-button', disabled: busy || selectionDirty || selectedIds.length === 0,
            onClick: () => onConfirm(plan.planId),
          }, L('确认写入所选项目', 'Confirm selected items')) : null,
          canPreview ? h('button', {
            type: 'button', id: 'guide-plan-cancel', className: 'soulheart-button soulheart-button-quiet', disabled: busy,
            onClick: () => onCancel(plan.planId),
          }, L('取消预览', 'Cancel preview')) : null,
          canPreview ? h('button', {
            type: 'button', id: 'guide-plan-revoke', className: 'soulheart-button soulheart-button-quiet', disabled: busy,
            onClick: () => onRevoke(plan.planId),
          }, L('撤回本次确认许可', 'Withdraw this confirmation')) : null,
          agentPending ? h('button', {
            type: 'button', id: 'guide-plan-accept', className: 'soulheart-button', disabled: busy,
            onClick: () => onAccept(plan.planId),
          }, L('由我确认这份提案', 'I confirm this proposal')) : null,
          agentPending ? h('button', {
            type: 'button', id: 'guide-plan-reject', className: 'soulheart-button soulheart-button-quiet', disabled: busy,
            onClick: () => onReject(plan.planId),
          }, L('拒绝，不写入', 'Reject without writing')) : null,
          !canPreview && !agentPending && unfinished && plan.ready !== false && plan.status !== 'expired' && plan.status !== 'revoked' && plan.status !== 'superseded' && plan.status !== 'cancelled' && plan.status !== 'undone' ? h('button', {
            type: 'button', id: 'guide-plan-retry', className: 'soulheart-button', disabled: busy,
            onClick: () => onRetry(plan.planId),
          }, L('只重试未完成项', 'Retry unfinished items only')) : null,
          hasSuccess && ['applied', 'partial', 'failed', 'partially-undone', 'needs-review'].includes(plan.status) ? h('button', {
            type: 'button', id: 'guide-plan-undo-preview', className: 'soulheart-button soulheart-button-quiet', disabled: busy,
            onClick: () => onUndoPreview(plan.planId),
          }, L('查看分项回退影响', 'Preview itemised undo')) : null));
    }

    function GuidePanel({ t, lang, data, call, onGo }) {
      const L = (zh, en) => (lang === 'zh' ? zh : en);
      const scope = data?.diaryContext ? {
        workspaceId: data.diaryContext.workspaceId,
        sessionId: data.diaryContext.sessionId,
        contextAudience: 'owner',
      } : null;
      const scopeKey = scope ? `${scope.workspaceId}\u0000${scope.sessionId}` : 'none';
      const [view, setView] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [mode, setMode] = React.useState('normal');
      const [section, setSection] = React.useState('first');
      const [refreshTick, setRefreshTick] = React.useState(0);
      const [plan, setPlan] = React.useState(null);
      const [selectedIds, setSelectedIds] = React.useState([]);
      const [undo, setUndo] = React.useState(null);
      const [undoSelectedIds, setUndoSelectedIds] = React.useState([]);
      const [onboardingMode, setOnboardingMode] = React.useState('preset');
      const [preset, setPreset] = React.useState('minimal');
      const [onboardCaps, setOnboardCaps] = React.useState([]);
      const [scenarioIds, setScenarioIds] = React.useState([]);
      const [onboardingSuggestion, setOnboardingSuggestion] = React.useState(null);
      const [timeZone, setTimeZone] = React.useState(() => {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
      });
      const [allowedSources, setAllowedSources] = React.useState([]);
      const [scan, setScan] = React.useState(null);
      const [candidateSources, setCandidateSources] = React.useState([]);
      const [candidatePrefs, setCandidatePrefs] = React.useState([]);
      const [selectedCandidates, setSelectedCandidates] = React.useState([]);
      const [sourceDraft, setSourceDraft] = React.useState({ label: '', key: '', text: '' });
      const [prefDraft, setPrefDraft] = React.useState('');
      const [adoptionPreview, setAdoptionPreview] = React.useState(null);
      const [adoptionRoutine, setAdoptionRoutine] = React.useState({ mode: 'keep', sleepAt: '', wakeAt: '' });
      const [memoryMode, setMemoryMode] = React.useState('keep-external');
      const [wishText, setWishText] = React.useState('');
      const [answers, setAnswers] = React.useState({});
      const [wishPreviewMode, setWishPreviewMode] = React.useState(null);
      const [wishModules, setWishModules] = React.useState(['routine', 'persona']);
      const [wishRoutine, setWishRoutine] = React.useState({ sleepAt: '23:30', wakeAt: '07:30' });
      const [wishPreference, setWishPreference] = React.useState('');
      const [wishAnniversary, setWishAnniversary] = React.useState({ subject: '', title: '', startDate: '' });
      const [feedbackText, setFeedbackText] = React.useState('以后别这样了');
      const [feedbackReason, setFeedbackReason] = React.useState('');
      const [feedbackResult, setFeedbackResult] = React.useState(null);
      const [feedbackCandidateId, setFeedbackCandidateId] = React.useState('');
      const [exitPreview, setExitPreview] = React.useState(null);
      const [exitRestore, setExitRestore] = React.useState(true);
      const [exitConfirm, setExitConfirm] = React.useState(false);
      const [exportText, setExportText] = React.useState('');

      React.useEffect(() => {
        let alive = true;
        setError('');
        if (!view) setLoading(true);
        const payload = data?.diaryContext ? {
          workspaceId: data.diaryContext.workspaceId, sessionId: data.diaryContext.sessionId, contextAudience: 'owner',
        } : {};
        Promise.resolve().then(() => call('integration.view', payload)).then((result) => {
          if (!alive) return;
          if (!result?.ok) {
            setError(`${L('无法读取引导状态', 'Could not read guide state')} (${result?.code || 'unknown'})`);
            setLoading(false);
            return;
          }
          setView(result);
          setLoading(false);
        }).catch((err) => {
          if (!alive) return;
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        });
        return () => { alive = false; };
      }, [call, scopeKey, refreshTick, lang]);

      const refresh = () => setRefreshTick((value) => value + 1);
      const callIntegration = async (method, payload = {}) => await call(`integration.${method}`, { ...payload, ...(scope || {}) });
      const applyPlanResult = (result) => {
        if (result?.plan) {
          setPlan(result.plan);
          setSelectedIds((result.plan.items || []).filter((item) => item.selected !== false).map((item) => item.id));
        }
      };
      async function act(method, payload = {}, okMessage = '', options = {}) {
        if (busy) return null;
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await callIntegration(method, payload);
          applyPlanResult(result);
          if (!result?.ok) {
            if (result?.plan) setError(L('方案尚未全部完成，请按分项状态继续或查看冲突。', 'The plan did not fully complete. Continue from the item states or review conflicts.') + (result.code ? ` (${result.code})` : ''));
            else setError(`${L('操作未完成', 'Action did not complete')} (${result?.code || 'unknown'})`);
          } else if (okMessage) setNotice(okMessage);
          if (options.after) await options.after(result);
          if (options.refresh !== false) refresh();
          return result;
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
          return null;
        } finally { setBusy(false); }
      }

      const planItemIds = plan ? (plan.items || []).filter((item) => item.selected !== false).map((item) => item.id) : [];
      const selectionDirty = planItemIds.length > 0 && (selectedIds.length !== planItemIds.length || planItemIds.some((id) => !selectedIds.includes(id)));

      async function copyText(text, label) {
        try {
          if (!globalThis.navigator?.clipboard?.writeText) throw new Error('clipboard unavailable');
          await globalThis.navigator.clipboard.writeText(text);
          setNotice(L(`${label}已复制。`, `${label} copied.`));
          setError('');
        } catch {
          setError(L('浏览器未允许自动复制，请手动选择文本复制。', 'The browser did not allow copying. Select the text and copy it manually.'));
        }
      }

      function onboardingPayload(extra = {}) {
        const modeValue = extra.mode ?? onboardingMode;
        return {
          mode: modeValue,
          presetId: modeValue === 'forYou' ? 'custom' : preset,
          capabilityIds: modeValue === 'forYou' ? undefined : (preset === 'custom' ? onboardCaps : undefined),
          scenarioIds, timeZone, ...extra,
        };
      }
      async function previewPreset(id) {
        setPreset(id); setOnboardingMode('preset'); setOnboardingSuggestion(null);
        await act('onboardingPreview', {
          mode: 'preset', presetId: id, capabilityIds: id === 'custom' ? onboardCaps : undefined, timeZone,
        }, '', { refresh: false, after: (result) => { if (result?.ok) setOnboardingSuggestion(result); } });
      }
      async function previewForYou() {
        setOnboardingMode('forYou'); setOnboardingSuggestion(null);
        await act('onboardingPreview', { mode: 'forYou', scenarioIds, timeZone }, '', { refresh: false, after: (result) => { if (result?.ok) setOnboardingSuggestion(result); } });
      }
      async function generateOnboardingPlan() {
        const result = await act('onboardingPlan', onboardingPayload(), '', { refresh: false });
        if (result?.ok) {
          setOnboardingSuggestion(null);
          setNotice(result.noChange
            ? L('当前配置已保留，没有需要新写入的项目。', 'Existing configuration is retained; nothing new needs to be written.')
            : L('已生成可编辑方案，确认前没有写入业务状态。', 'An editable plan is ready. No business state was written before confirmation.'));
        }
      }
      async function addCapability(id) {
        const result = await act('onboardingPlan', { mode: 'add', capabilityId: id, timeZone }, '', { refresh: false });
        if (result?.ok) {
          setNotice(result.noChange
            ? L('这项已在当前配置中，未生成重复方案。', 'This is already in the current configuration; no duplicate plan was created.')
            : L('已生成单项添加方案，确认前不会写入。', 'A one-capability plan is ready; nothing is written before confirmation.'));
        }
      }
      async function skipOnboarding() {
        await act('onboardingSkip', {}, L('已跳过引导；插件入口仍可用。', 'Guide skipped; the plugin entries remain available.'));
        setOnboardingSuggestion(null);
      }
      async function reopenOnboarding() {
        await act('onboardingReopen', {}, L('引导已重新打开，未重新初始化模块或清空历史。', 'Guide reopened without reinitialising modules or clearing history.'));
      }
      async function updatePlanSelection(planId, ids) {
        if (ids.length === 0) { setError(L('至少选择一项。', 'Select at least one item.')); return; }
        await act('planSelectionPreview', { planId, itemIds: ids }, L('已按新的勾选重新计算预览，旧方案失效。', 'The preview was recalculated from the new selection; the old plan is invalid.'), { refresh: false });
      }
      async function confirmPlan(planId) {
        const result = await act('planApply', { planId, confirm: true }, L('所选项目已写入并回读；重复确认不会重复执行。', 'Selected items were written and read back; confirming again does not replay them.'));
        if (result?.ok && plan?.kind && ['onboarding', 'capability'].includes(plan.kind)) {
          setOnboardingSuggestion(null);
        }
      }
      async function cancelPlan(planId) {
        await act('planCancel', { planId }, L('预览已取消，未写入业务状态。', 'Preview cancelled; no business state was written.'));
        setPlan(null); setSelectedIds([]); setUndo(null);
      }
      async function revokePlan(planId) {
        await act('planRevoke', { planId }, L('本次确认许可已撤回；该预览不能再次确认。', 'This confirmation permission was withdrawn; the preview cannot be confirmed.'));
        setPlan(null); setSelectedIds([]); setUndo(null);
      }
      async function rejectPlan(planId) {
        const result = await act('planReject', { planId, confirm: true }, L('已拒绝这份提案，未写入业务状态。', 'Proposal rejected; no business state was written.'));
        if (result?.ok) { setPlan(null); setSelectedIds([]); }
      }
      async function acceptAgentPlan(planId) {
        await act('planApply', { planId, confirm: true }, L('已由你确认并应用这份提案；仍可逐项回退。', 'You confirmed and applied this proposal; itemised undo is still available.'));
      }
      async function loadUndoPreview(planId) {
        const result = await callIntegration('planUndoPreview', { planId });
        if (!result?.ok) { setError(`${L('无法预览回退', 'Could not preview undo')} (${result?.code || 'unknown'})`); return; }
        setUndo(result);
        setUndoSelectedIds((result.items || []).filter((item) => item.status === 'available').map((item) => item.itemId));
        setNotice('');
      }
      async function previewUndo(planId) {
        if (busy) return;
        setBusy(true); setError('');
        try { await loadUndoPreview(planId); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
      }
      async function applyUndo() {
        if (!undo || undoSelectedIds.length === 0) return;
        const result = await act('planUndoApply', { planId: undo.planId, itemIds: undoSelectedIds, confirm: true }, L('已回退所选项目；新写的日记、记忆、学习笔记和独立经历不受影响。', 'Selected items were reverted; newly written diaries, memories, learning notes and independent experiences stay intact.'));
        if (result?.plan) setPlan(result.plan);
        setUndo(null); setUndoSelectedIds([]);
      }
      async function previewWishFromText(answersToUse = answers) {
        if (busy) return;
        const switchingMode = wishPreviewMode !== null && wishPreviewMode !== 'text';
        if (switchingMode) setAnswers({});
        setWishPreviewMode('text');
        setBusy(true); setError(''); setNotice('');
        try {
          const payloadAnswers = switchingMode ? {} : { ...answersToUse };
          if (payloadAnswers.routineShiftMinutes !== undefined && payloadAnswers.routineShiftMinutes !== '') {
            payloadAnswers.routineShiftMinutes = Number(payloadAnswers.routineShiftMinutes);
          }
          const result = await callIntegration('wishPreview', { text: wishText, answers: payloadAnswers, timeZone });
          if (result?.code === 'feedback-intent') {
            setNotice(L('这是一句“以后别这样了”，请到下方定位具体对象；不会一口气关闭模块。', 'That sounds like “don’t do that again”. Use the feedback locator below; no modules are disabled wholesale.'));
            return;
          }
          if (result?.code === 'wish-undo-intent') {
            const candidates = [...(plan ? [plan] : []), ...((view?.plans) || [])]
              .filter((entry) => (entry.items || []).some((item) => item.status === 'success'));
            if (candidates.length === 0) { setError(L('没有可回退的最近许愿。', 'There is no applied wish to undo.')); return; }
            await loadUndoPreview(candidates[0].planId);
            return;
          }
          if (result?.plan) {
            setPlan(result.plan);
            setSelectedIds((result.plan.items || []).filter((item) => item.selected !== false).map((item) => item.id));
            setUndo(null);
          }
          if (!result?.ok) setError(`${L('无法生成方案', 'Could not create plan')} (${result?.code || 'unknown'})`);
          else if (result.plan?.clarifications?.length > 0) setNotice(L('请先回答影响结果的关键问题，再重新预览。', 'Answer the key questions that affect the result, then preview again.'));
          else if (result.plan) setNotice(L('方案已生成；确认前不会写入。', 'Plan ready; nothing is written before confirmation.'));
          refresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      function wishFormPayload(answersToUse = answers) {
        const selected = [...wishModules];
        const payload = {
          selectedModules: selected,
          routine: { ...wishRoutine, timeZone },
          preference: { text: wishPreference, scope: 'global' },
          timeZone,
          answers: { ...answersToUse },
        };
        if (selected.includes('dream-pause')) payload.dreamPause = { subject: 'agent', timeZone };
        if (selected.includes('plan-move')) payload.planMove = { subject: 'agent', timeZone };
        if (selected.includes('anniversary')) {
          payload.anniversary = {
            subject: wishAnniversary.subject,
            title: wishAnniversary.title,
            startDate: wishAnniversary.startDate,
            timeZone,
          };
        }
        return payload;
      }
      async function previewWishFromForm(answersToUse = answers) {
        if (busy) return null;
        const switchingMode = wishPreviewMode !== null && wishPreviewMode !== 'form';
        if (switchingMode) setAnswers({});
        setWishPreviewMode('form');
        return await act('wishFormPreview', wishFormPayload(switchingMode ? {} : answersToUse), '', { refresh: false });
      }
      async function submitWishForm() {
        await previewWishFromForm(answers);
      }
      async function locateFeedback() {
        setFeedbackResult(null); setFeedbackCandidateId('');
        const result = await act('feedbackCandidates', { text: feedbackText }, '', {
          refresh: false,
          after: (value) => {
            if (!value?.ok) return;
            setFeedbackResult(value);
            setFeedbackCandidateId(value.selected?.id || '');
            if (value.candidates?.length === 0) setNotice(guideLocalized(value.message, lang));
          },
        });
        return result;
      }
      async function actOnFeedback() {
        if (!feedbackCandidateId) { setError(L('请先只选择一个对象。', 'Select exactly one target first.')); return; }
        const result = await act('feedbackAct', { candidateId: feedbackCandidateId, confirm: true }, L('只处理了所选的那一项，未关闭其它模块。', 'Only the selected item was acted on; no other module was closed.'), { refresh: false });
        if (result?.requiresUndoPreview) await loadUndoPreview(result.planId);
        else refresh();
      }
      async function recordFeedback() {
        if (!feedbackCandidateId) { setError(L('请先只选择一个对象。', 'Select exactly one target first.')); return; }
        await act('feedbackRecord', {
          targetId: feedbackCandidateId, reason: feedbackReason || feedbackText, explicit: true,
        }, '', { after: (result) => {
          if (!result?.ok) return;
          if (result.suggestion) {
            setNotice(result.suggestion.visibleProactively
              ? L('已生成可解释建议，并通过 G 的授权、静默与频率检查后显示。未自动改配置。', 'An explainable suggestion was generated and shown through G’s authorization, quiet and frequency checks. No configuration was changed automatically.')
              : L('建议已记录，但 G 当前不投递（未启用、静默或频率限制）；不会主动显示，也没有改配置。', 'The suggestion was recorded, but G did not deliver it (off, quiet or rate-limited); it is not shown proactively and nothing was reconfigured.'));
          } else setNotice(L('已记录这次明确反馈；尚未达到重复阈值，或该规则已被忽略/不再建议。', 'Explicit feedback recorded; the repeat threshold is not met, or this rule is ignored/muted.'));
        } });
      }
      async function resolveSuggestion(id, action) {
        const method = action === 'mute' ? 'feedbackMute' : 'feedbackIgnore';
        await act(method, { suggestionId: id, confirm: true },
          action === 'mute' ? L('以后不再就这一项生成建议；配置与授权未改。', 'No more suggestions for this item; configuration and grants are unchanged.') : L('已忽略这条建议；配置与授权未改。', 'Suggestion ignored; configuration and grants are unchanged.'),
          { refresh: false });
        refresh();
      }
      async function runAdoptionScan() {
        await act('adoptionScan', { allowedSources }, '', { refresh: false, after: (result) => { if (result?.ok) setScan(result); } });
      }
      function candidatePayload() {
        return {
          sources: candidateSources, preferences: candidatePrefs,
        };
      }
      async function previewAdoption() {
        await act('adoptionPreview', {
          personaCandidate: candidatePayload(), selectedCandidateIds: selectedCandidates,
          routine: { ...adoptionRoutine, timeZone }, memoryMode, timeZone,
        }, '', { refresh: false, after: (result) => { if (result?.ok) setAdoptionPreview(result); } });
      }
      async function makeAdoptionPlan() {
        const result = await act('adoptionPlan', {
          personaCandidate: candidatePayload(), selectedCandidateIds: selectedCandidates,
          routine: { ...adoptionRoutine, timeZone }, memoryMode, timeZone,
        }, '', { refresh: false, after: (value) => {
          if (value?.responsibility) setAdoptionPreview((previous) => ({ ...(previous || {}), responsibility: value.responsibility, memory: value.memory, personaDiff: value.personaDiff }));
        } });
        if (result?.ok && !result.plan) setNotice(L('没有需要写入的新项，旧人设与历史保持原状。', 'Nothing new to write; the existing persona and history stay as they are.'));
      }
      function addCandidateSource() {
        const label = sourceDraft.label.trim(); const textValue = sourceDraft.text.trim();
        if (!label || !textValue) { setError(L('请填写来源名称和原文；不确定的来源不会套用模板。', 'Provide a source label and text; unrelated templates are never applied.')); return; }
        const id = `ui-src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        setCandidateSources((previous) => [...previous, {
          candidateId: id, label, key: sourceDraft.key.trim() || label, text: textValue, scope: 'global', priority: 100,
        }]);
        setSelectedCandidates((previous) => previous.filter((entry) => entry !== id));
        setSourceDraft({ label: '', key: '', text: '' });
        setError('');
      }
      function addCandidatePref() {
        const value = prefDraft.trim();
        if (!value) { setError(L('请填写一条想加入的表达偏好。', 'Enter an expression preference to add.')); return; }
        const id = `ui-pref-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        setCandidatePrefs((previous) => [...previous, { candidateId: id, text: value, scope: 'global' }]);
        setPrefDraft(''); setError('');
      }
      function toggleCandidate(id, checked) {
        setSelectedCandidates((previous) => checked ? [...new Set([...previous, id])] : previous.filter((entry) => entry !== id));
      }
      async function exportExitData() {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await callIntegration('exitExport', {});
          if (!result?.ok) { setError(`${L('导出失败', 'Export failed')} (${result?.code || 'unknown'})`); return; }
          const pretty = JSON.stringify(result.document, null, 2);
          setExportText(pretty);
          setNotice(L('退出前导出已生成；请把保存的 JSON 留在你能找到的位置。它不会删除本机数据。', 'Exit export generated. Keep the JSON somewhere you can find it; it does not delete local data.'));
          try {
            const blob = new Blob([pretty], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url; anchor.download = 'soulheart-exit-export.json'; anchor.rel = 'noopener';
            document.body.appendChild(anchor); anchor.click(); anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch { /* the text area below still provides a manual path */ }
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function previewExit() {
        await act('exitPreview', { restoreConfig: exitRestore }, '', { refresh: false, after: (result) => {
          if (result?.ok) { setExitPreview(result); setExitConfirm(false); }
        } });
      }
      async function applyExit() {
        if (!exitConfirm) { setError(L('请先勾选确认：停止后续注入与心海所属活动，且不会自动删库。', 'First confirm that future injection and Soulheart-owned activities stop without deleting data.')); return; }
        const result = await act('exitApply', {
          confirm: true, restoreConfig: exitRestore, previewToken: exitPreview?.previewToken ?? null,
        }, '', { refresh: false });
        setExitConfirm(false);
        if (result?.code && ['exit-preview-stale', 'exit-preview-required', 'exit-preview-expired'].includes(result.code)) {
          setError('');
          setNotice(L(
            '所属活动已停止；预览后接入配置发生变化，本次没有恢复未经预览展示的配置。请重新查看退出影响并再次确认。',
            'Soulheart-owned activities have stopped. Adoption configuration changed after the preview, so no unseen recovery was applied. Review the exit impact again and confirm.',
          ));
        }
        if (result) setExitPreview(null);
        refresh();
      }
      async function resumeAfterExit() {
        await act('exitResume', { confirm: true }, L('引导已重新打开；此前撤回的授权不会恢复。', 'Guide reopened; previously revoked grants are not restored.'));
      }

      if (loading && !view) return h('div', { id: 'soulheart-tab-guide', role: 'tabpanel', 'aria-labelledby': 'soulheart-tab-button-guide' }, h('p', { className: 'soulheart-section-sub' }, L('正在读取引导与当前模块状态…', 'Reading the guide and current module state…')));
      if (!view && error) return h('div', { id: 'soulheart-tab-guide', role: 'tabpanel', 'aria-labelledby': 'soulheart-tab-button-guide' },
        h('div', { className: 'soulheart-migration-note', role: 'alert' }, error),
        h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', className: 'soulheart-button', onClick: refresh }, L('重试', 'Retry'))));
      if (!view) return null;

      const onboardingOpen = ['new', 'in_progress'].includes(view.onboarding.status);
      const advanced = mode === 'advanced';
      const sectionButton = (id, label) => h('button', {
        type: 'button', id: `soulheart-tab-button-${id}`, className: 'soulheart-button', 'aria-pressed': section === id,
        onClick: () => setSection(id),
      }, label);
      const onboardingPresetLabel = (id) => {
        const found = (view.presets || []).find((entry) => entry.id === id);
        return guideLocalized(found?.label, lang) || id;
      };
      const deliveryLabel = (delivery) => delivery === 'included'
        ? L('随包提供', 'Included') : delivery === 'enable-on-demand' ? L('按需启用', 'Enable on demand') : L('添加卡片', 'Add a card');
      const capabilityGo = (id) => {
        if (!onGo) return;
        const target = id === 'heartbeat' ? 'routine' : id === 'proactive' ? 'g' : id === 'autonomy' ? 'autonomy'
          : id === 'life' ? 'life' : id === 'knowledge' ? 'j'
            : id === 'sleep-dream' ? 'sleep' : id === 'day-plan' ? 'days' : id === 'dates' ? 'dates' : 'overview';
        onGo(target);
      };
      const clarificationAnswerFields = {
        plan_move_target: 'planMovePlanId',
        anniversary_start: 'anniversaryStart',
        dream_pause_subject: 'dreamPauseSubject',
        plan_move_subject: 'planMoveSubject',
        anniversary_subject: 'anniversarySubject',
        dream_pause_timezone: 'dreamPauseTimeZone',
        anniversary_timezone: 'anniversaryTimeZone',
      };
      const clarifyChoiceLabel = (value) => {
        if (value === 'user') return L('我 / 用户', 'Me / user');
        if (value === 'agent') return L('她 / 心海', 'Her / Soulheart');
        if (value === 'joint') return L('共同', 'Joint');
        if (value === 'third-party') return L('第三方', 'Third party');
        return String(value);
      };
      const responsibility = adoptionPreview?.responsibility || plan?.responsibility || null;
      const memoryState = adoptionPreview?.memory || plan?.memory || null;
      const renderList = (items, labelFor) => items?.length
        ? h('ul', { className: 'soulheart-list' }, items.map((entry, index) => h('li', { key: index }, labelFor(entry))))
        : null;

      return h('div', { id: 'soulheart-tab-guide', role: 'tabpanel', 'aria-labelledby': 'soulheart-tab-button-guide' },
        h('div', { className: 'soulheart-guide-head' },
          h('div', { className: 'soulheart-section-head' },
            h('h2', { className: 'soulheart-section-title' }, L('一个入口，四段体验', 'One entry, four experiences')),
            h('p', { className: 'soulheart-section-sub' }, L('先选一个最小起点，随时可反悔；接入旧鱼不重新初始化；退出不会清空数据。模式切换不改变业务行为。', 'Start minimal and stay able to undo; adopting preserves existing data; exit never clears data. Switching modes changes no behaviour.'))),
          h('div', { className: 'soulheart-actions', role: 'group', 'aria-label': L('显示模式', 'Display mode') },
            h('button', { type: 'button', id: 'guide-mode-normal', className: 'soulheart-button', 'aria-pressed': mode === 'normal', onClick: () => setMode('normal') }, L('普通模式', 'Normal')),
            h('button', { type: 'button', id: 'guide-mode-advanced', className: 'soulheart-button', 'aria-pressed': mode === 'advanced', onClick: () => setMode('advanced') }, L('高级模式', 'Advanced')))),
        h('nav', { className: 'soulheart-guide-sections', 'aria-label': L('引导的四段体验', 'Four guide sections') },
          sectionButton('first', L('第一次使用 · 选起点', 'First use · start')),
          sectionButton('protect', L('保护旧鱼 · 增量接入', 'Protect existing · adopt')),
          sectionButton('wish', L('许愿与反悔', 'Wishes & undo')),
          sectionButton('exit', L('长期使用与退出', 'Long-term use & exit'))),
        error ? h('div', { className: 'soulheart-migration-note', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'soulheart-message soulheart-message-ok', role: 'status' }, notice) : null,
        !scope ? h('div', { className: 'soulheart-migration-note', role: 'status' }, L('当前工作区/会话作用域尚未就绪：可以查看静态说明，但扫描、预览与写入保持禁用。', 'The current workspace/session scope is not ready yet: static instructions are visible, while scan, preview and write stay disabled.')) : null,
        plan ? h(GuidePlanBlock, {
          plan, lang, busy: busy || !scope, selectedIds, setSelectedIds, selectionDirty, advanced: mode === 'advanced',
          onConfirm: confirmPlan, onCancel: cancelPlan, onRevoke: revokePlan, onReject: rejectPlan, onRetry: confirmPlan,
          onSelectPreview: updatePlanSelection, onUndoPreview: previewUndo, onAccept: acceptAgentPlan,
        }) : null,
        plan && (plan.clarifications || []).length > 0 ? h('section', { className: 'soulheart-source-card' },
          h('h3', { className: 'soulheart-source-title' }, L('先回答影响结果的关键问题', 'Answer the key questions')),
          ...(plan.clarifications || []).map((clarification) => {
            const id = clarification.id; const field = clarification.field;
            if (id === 'routine_time') return h('div', { key: id },
              h('label', { className: 'soulheart-field-label', htmlFor: 'guide-clarify-routine-shift' }, guideLocalized(clarification.question, lang)),
              h('div', { className: 'soulheart-guide-row' },
                h('input', {
                  id: 'guide-clarify-routine-shift', className: 'soulheart-input soulheart-guide-grow', type: 'number', min: -720, max: 720, step: 5,
                  value: answers.routineShiftMinutes ?? '', placeholder: L('例如 30（分钟后移；负数提前）', 'e.g. 30 minutes later; negative means earlier'),
                  onChange: (event) => setAnswers({ ...answers, routineShiftMinutes: event.target.value }),
                })));
            if (id === 'routine_subject' || id === 'persona_subject') {
              const keyName = id === 'routine_subject' ? 'routineSubject' : 'personaSubject';
              return h('div', { key: id },
                h('label', { className: 'soulheart-field-label', htmlFor: `guide-clarify-${id}` }, guideLocalized(clarification.question, lang)),
                h('select', {
                  id: `guide-clarify-${id}`, className: 'soulheart-input', value: answers[keyName] ?? '',
                  onChange: (event) => setAnswers({ ...answers, [keyName]: event.target.value }),
                },
                  h('option', { value: '' }, L('请选择', 'Choose')),
                  h('option', { value: 'user' }, L('我 / 我们', 'Me / us')),
                  h('option', { value: 'agent' }, L('她 / 心海', 'Her / Soulheart'))));
            }
            if (id === 'routine_timezone') return h('div', { key: id },
              h('label', { className: 'soulheart-field-label', htmlFor: 'guide-clarify-timezone' }, guideLocalized(clarification.question, lang)),
              h('input', {
                id: 'guide-clarify-timezone', className: 'soulheart-input', type: 'text', value: answers.timeZone ?? timeZone,
                onChange: (event) => setAnswers({ ...answers, timeZone: event.target.value }),
              }));
            if (id === 'routine_base') return h('div', { key: id },
              h('label', { className: 'soulheart-field-label', htmlFor: 'guide-clarify-sleep' }, guideLocalized(clarification.question, lang)),
              h('div', { className: 'soulheart-guide-row' },
                h('input', { id: 'guide-clarify-sleep', className: 'soulheart-input soulheart-guide-grow', type: 'time', value: answers.sleepAt ?? '', onChange: (event) => setAnswers({ ...answers, sleepAt: event.target.value }) }),
                h('input', { id: 'guide-clarify-wake', className: 'soulheart-input soulheart-guide-grow', type: 'time', value: answers.wakeAt ?? '', onChange: (event) => setAnswers({ ...answers, wakeAt: event.target.value }) })));
            if (id === 'persona_text') return h('div', { key: id },
              h('label', { className: 'soulheart-field-label', htmlFor: 'guide-clarify-persona-text' }, guideLocalized(clarification.question, lang)),
              h('textarea', {
                id: 'guide-clarify-persona-text', className: 'soulheart-guide-textarea', value: answers.personaText ?? '',
                onChange: (event) => setAnswers({ ...answers, personaText: event.target.value }),
              }));
            const answerField = clarificationAnswerFields[id] || field || id;
            if (id === 'plan_move_target') {
              const planOptions = Array.isArray(clarification.planOptions) ? clarification.planOptions : [];
              return h('div', { key: id },
                h('label', { className: 'soulheart-field-label', htmlFor: `guide-clarify-${id}` }, guideLocalized(clarification.question, lang)),
                h('select', {
                  id: `guide-clarify-${id}`, className: 'soulheart-input', value: answers[answerField] ?? '',
                  onChange: (event) => setAnswers({ ...answers, [answerField]: event.target.value }),
                },
                  h('option', { value: '' }, planOptions.length > 0 ? L('请选择计划', 'Choose a plan') : L('没有可选的计划', 'No eligible plan')),
                  ...planOptions.map((option) => {
                    const label = [option.title || option.planId, option.date, option.timeZone, option.status].filter(Boolean).join(' · ');
                    return h('option', { key: option.planId, value: option.planId }, label);
                  })));
            }
            if (clarification.kind === 'choice' && Array.isArray(clarification.options) && clarification.options.length > 0) {
              return h('div', { key: id },
                h('label', { className: 'soulheart-field-label', htmlFor: `guide-clarify-${id}` }, guideLocalized(clarification.question, lang)),
                h('select', {
                  id: `guide-clarify-${id}`, className: 'soulheart-input', value: answers[answerField] ?? '',
                  onChange: (event) => setAnswers({ ...answers, [answerField]: event.target.value }),
                },
                  h('option', { value: '' }, L('请选择', 'Choose')),
                  ...clarification.options.map((option) => h('option', { key: String(option), value: option }, clarifyChoiceLabel(option)))));
            }
            return h('div', { key: id },
              h('label', { className: 'soulheart-field-label', htmlFor: `guide-clarify-${id}` }, guideLocalized(clarification.question, lang)),
              h('input', {
                type: 'text', id: `guide-clarify-${id}`, className: 'soulheart-input', value: answers[answerField] ?? '',
                onChange: (event) => setAnswers({ ...answers, [answerField]: event.target.value }),
              }));
          }),
          h('div', { className: 'soulheart-actions' },
            h('button', {
              type: 'button', id: 'guide-clarify-repreview', className: 'soulheart-button', disabled: busy || !scope,
              onClick: () => (wishPreviewMode === 'form' ? previewWishFromForm(answers) : previewWishFromText(answers)),
            }, L('带着回答重新预览', 'Preview again with answers')))) : null,
        undo ? h('section', { className: 'soulheart-source-card', id: 'soulheart-guide-undo' },
          h('h3', { className: 'soulheart-source-title' }, L('回退影响预览（只处理本次写入）', 'Undo impact (only this plan’s writes)')),
          h('p', { className: 'soulheart-source-copy' }, guideLocalized(undo.summary, lang)),
          h('ul', { className: 'soulheart-list' }, (undo.items || []).map((entry) => h('li', { key: entry.itemId },
            (entry.status === 'available') ? h('label', { className: 'soulheart-guide-inline', style: { display: 'flex' } },
              h('input', {
                type: 'checkbox', id: `guide-undo-item-${entry.itemId}`, checked: undoSelectedIds.includes(entry.itemId), disabled: busy,
                onChange: (event) => setUndoSelectedIds((previous) => event.target.checked ? [...new Set([...previous, entry.itemId])] : previous.filter((id) => id !== entry.itemId)),
              }),
              h('span', null, `${guideLocalized(entry.label, lang) || entry.action} · ${guideDiffStatus(entry.status, lang)} · ${entry.reason || ''}`)) :
              h('span', null, `${guideLocalized(entry.label, lang) || entry.action} · ${guideDiffStatus(entry.status, lang)} · ${entry.reason || ''}`)))),
          h('div', { className: 'soulheart-actions' },
            h('button', { type: 'button', id: 'guide-undo-confirm', className: 'soulheart-button', disabled: busy || undoSelectedIds.length === 0, onClick: applyUndo }, L('确认回退所选', 'Confirm selected undo')),
            h('button', { type: 'button', id: 'guide-undo-close', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setUndo(null) }, L('关闭回退预览', 'Close undo preview')))) : null,
        section === 'first' ? h('div', null,
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('还没安装？先拿到可复制的官方步骤', 'Not installed yet? Get copyable official steps')),
            h('p', { className: 'soulheart-source-copy' }, L('插件未安装前无法接收口令。先由 DSH 官方入口或你按下面的短提示词操作；这是给宿主的安装请求，不是插件自安装能力。', 'Before installation the plugin cannot receive prompts. Use the DSH official entry or copy this short prompt; it asks the Host, not a self-installing plugin.')),
            h('pre', { className: 'soulheart-guide-pre', id: 'guide-install-short-prompt' }, guideLocalized(view.install.shortPrompt, lang)),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-copy-install-prompt', className: 'soulheart-button', onClick: () => copyText(guideLocalized(view.install.shortPrompt, lang), L('安装短提示词', 'Install prompt')) }, L('复制安装短提示词', 'Copy install prompt')),
              h('button', { type: 'button', id: 'guide-copy-uninstall-command', className: 'soulheart-button soulheart-button-quiet', onClick: () => copyText(view.install.uninstallCommand, L('卸载命令', 'Uninstall command')) }, L('复制官方卸载命令', 'Copy official uninstall command'))),
            h('pre', { className: 'soulheart-guide-pre' }, view.install.uninstallCommand),
            h('ul', { className: 'soulheart-list' }, ...(guideLocalized(view.install.verifySteps, lang) || []).map((entry, index) => h('li', { key: index }, entry))),
            h('p', { className: 'soulheart-source-copy' }, L('安装后回到本页；跳过后入口仍可用，重新打开只读取当前状态，不重复初始化。', 'After installing, return here. Skipping keeps entries usable; reopening reads current state without reinitialising.')),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-copy-post-install-prompt', className: 'soulheart-button', onClick: () => copyText(guideLocalized(view.install.postInstallPrompt, lang), L('安装后核对提示词', 'Post-install prompt')) }, L('复制安装后核对提示词', 'Copy post-install prompt')))),
          !onboardingOpen && scope ? h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, view.onboarding.status === 'skipped' ? L('已跳过引导', 'Guide skipped') : L('引导已完成', 'Guide completed')),
            h('p', { className: 'soulheart-source-copy' }, L('插件入口仍可用；当前状态与历史保持。重新打开会先读取现在，不初始化或清空。', 'Plugin entries remain available; current state and history stay. Reopening reads the present without initialising or clearing.')),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-reopen', className: 'soulheart-button', disabled: busy || !scope, onClick: reopenOnboarding }, L('重新打开引导', 'Reopen guide')))) : null,
          onboardingOpen ? h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('先选一个能独立用的起点', 'Choose one independently usable start')),
            h('p', { className: 'soulheart-source-copy' }, L('先看场景，不必懂模块编号。每一张卡片都写明会发生什么、需要什么权限、怎么停。', 'Start from a scenario, not module letters. Each card states what happens, what permission it needs and how to stop.')),
            h('div', { className: 'soulheart-guide-grid' }, (view.scenarios || []).map((scenario) => h('article', { className: 'soulheart-guide-card', key: scenario.id },
              h('h4', null, guideLocalized(scenario.label, lang)),
              h('p', null, guideLocalized(scenario.summary, lang)),
              h('ul', { className: 'soulheart-list' }, ...(guideLocalized(scenario.outcomes, lang) || []).map((entry, index) => h('li', { key: index }, entry))),
              h('p', null, `${L('权限：', 'Permission: ')}${(guideLocalized(scenario.permissions, lang) || []).join(' ')}`),
              h('p', null, `${L('怎么停：', 'How to stop: ')}${guideLocalized(scenario.stop, lang)}`),
              h('label', { className: 'soulheart-guide-inline' },
                h('input', {
                  type: 'checkbox', id: `guide-scenario-${scenario.id}`, checked: scenarioIds.includes(scenario.id), disabled: busy || !scope,
                  onChange: (event) => setScenarioIds((previous) => event.target.checked ? [...new Set([...previous, scenario.id])] : previous.filter((id) => id !== scenario.id)),
                }),
                L('作为“你看着办”的参考', 'Use for “you decide”'))))),
            h('h4', { className: 'soulheart-guide-subhead' }, L('四种起点（可切换，不更改历史）', 'Four starts (switchable without changing history)')),
            h('div', { className: 'soulheart-actions', role: 'group', 'aria-label': L('起点', 'Start presets') },
              ...(view.presets || []).map((entry) => h('button', {
                type: 'button', id: `guide-preset-${entry.id}`, className: 'soulheart-button', 'aria-pressed': preset === entry.id && onboardingMode === 'preset',
                disabled: busy || !scope, onClick: () => previewPreset(entry.id),
              }, onboardingPresetLabel(entry.id)))),
            preset === 'custom' && onboardingMode === 'preset' ? h('div', { className: 'soulheart-actions' },
              ...[['routine', L('保存 A 作息', 'Save A routine')], ['persona', L('保存一条表达偏好', 'Save one expression preference')]].map(([id, label]) => h('label', { className: 'soulheart-guide-inline', key: id },
                h('input', {
                  type: 'checkbox', id: `guide-custom-${id}`, checked: onboardCaps.includes(id), disabled: busy || !scope,
                  onChange: (event) => { setOnboardingSuggestion(null); setOnboardCaps((previous) => event.target.checked ? [...new Set([...previous, id])] : previous.filter((entry) => entry !== id)); },
                }), label))) : null,
            h('div', { className: 'soulheart-guide-row' },
              h('label', { className: 'soulheart-field-label', htmlFor: 'guide-timezone', style: { flex: '1 1 180px' } }, L('作息时区（浏览器自动检测，可改）', 'Routine time zone (detected, editable)')),
              h('input', { id: 'guide-timezone', className: 'soulheart-input soulheart-guide-grow', value: timeZone, onChange: (event) => setTimeZone(event.target.value), disabled: busy || !scope })),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-plan-onboarding', className: 'soulheart-button', disabled: busy || !scope, onClick: generateOnboardingPlan }, L('生成可编辑待确认方案', 'Create editable plan')),
              h('button', { type: 'button', id: 'guide-for-you', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scope, onClick: previewForYou }, L('你看着办（只生成建议）', 'You decide (suggestion only)')),
              h('button', { type: 'button', id: 'guide-skip', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scope, onClick: skipOnboarding }, L('跳过引导', 'Skip guide'))),
            onboardingSuggestion ? h('div', { className: 'soulheart-migration-note', id: 'guide-onboarding-suggestion' },
              h('strong', null, L('可编辑建议（尚未写入）：', 'Editable suggestion (not written): ')),
              onboardingSuggestion.noChange ? L('当前状态无需初始化；已有配置保留。', 'No initialisation is needed; existing configuration is retained.') :
                (onboardingSuggestion.items || []).map((entry) => `${entry.module} ${guideLocalized(entry.label, lang)} ${entry.target?.sleepAt ? `${entry.target.sleepAt}–${entry.target.wakeAt}` : entry.target?.text || ''}`).join('；')) : null,
            advanced ? h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify({
              timeZone, preset, onboardingMode, selectedCapabilities: onboardCaps, scenarioIds,
              onboardingStatus: view.onboarding, preview: onboardingSuggestion,
            }, null, 2)) : null) : null,
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('随包提供、按需启用、添加卡片，是不同的事', 'Included, enable-on-demand and add-card are different things')),
            h('p', { className: 'soulheart-source-copy' }, L('可以先用一项，日后再加。未选项不会新增授权或后台任务；未添加的卡片保持安静，不会反复提醒。', 'Use one now and add later. Unselected items add no grant or background task; unadded cards stay silent without repeated reminders.')),
            h('div', { className: 'soulheart-guide-grid' }, (view.catalog || []).map((capability) => h('article', { className: 'soulheart-guide-card', key: capability.id, id: `guide-capability-${capability.id}` },
              h('h4', null, guideLocalized(capability.label, lang)),
              h('span', { className: 'soulheart-guide-pill' }, `${deliveryLabel(capability.delivery)} · ${capability.separateAuthorization ? L('需独立授权', 'Separate grant') : L('非独立授权项', 'No separate grant item')}`),
              h('p', null, guideLocalized(capability.detail, lang)),
              capability.paused ? h('p', null, `${L('暂停原因：', 'Paused because: ')}${capability.blockedReason}`) : null,
              advanced ? h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify({
                module: capability.module, requires: capability.requires, backgroundActivity: capability.backgroundActivity,
                available: capability.available, paused: capability.paused, blockedReason: capability.blockedReason,
              }, null, 2)) : null,
              h('div', { className: 'soulheart-actions' },
                ['routine', 'persona'].includes(capability.id) ? h('button', {
                  type: 'button', id: `guide-add-${capability.id}`, className: 'soulheart-button', disabled: busy || !scope || capability.paused,
                  onClick: () => addCapability(capability.id),
                }, L('添加这项', 'Add this')) : null,
                capability.delivery === 'enable-on-demand' && capability.module !== 'F/A' ? h('button', {
                  type: 'button', id: `guide-go-${capability.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: !onGo || capability.paused,
                  onClick: () => capabilityGo(capability.id),
                }, L('前往原面板单独确认', 'Open its own panel')) : null,
                capability.delivery === 'add-card' ? h('button', {
                  type: 'button', id: `guide-go-${capability.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: !onGo || capability.paused,
                  onClick: () => capabilityGo(capability.id),
                }, L('去总览管理卡片', 'Manage cards in Overview')) : null,
                capability.id === 'autonomy' ? h('button', {
                  type: 'button', id: 'guide-go-autonomy', className: 'soulheart-button soulheart-button-quiet', disabled: !onGo || capability.paused,
                  onClick: () => capabilityGo(capability.id),
                }, L('前往自主面板单独确认', 'Open autonomy panel')) : null))))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('当前状态与单卡错误隔离', 'Current state and isolated card failures')),
            h('p', { className: 'soulheart-source-copy' }, L('单卡读失败只影响这一项；其它独立项仍可操作。点“重试”只重新读取，不改变授权。', 'One failed card affects only that item; independent items remain usable. Retry rereads without changing grants.')),
            h('div', { className: 'soulheart-guide-grid' }, (view.health || []).map((card) => h('article', { className: 'soulheart-guide-card', key: card.id, id: `guide-health-${card.id}` },
              h('h4', null, card.id),
              h('span', { className: 'soulheart-guide-pill' }, card.ok ? L('可读', 'Readable') : L('读失败/不可用', 'Read failed / unavailable')),
              h('p', null, `${card.status}${card.code ? ` · ${card.code}` : ''}`),
              !card.ok ? h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: `guide-retry-${card.id}`, className: 'soulheart-button', disabled: busy, onClick: refresh }, L('重试读取', 'Retry read'))) : null,
              advanced ? h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify({ code: card.code, status: card.status, summary: card.summary }, null, 2)) : null))))) : null,
        section === 'protect' ? h('div', null,
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('检查哪些来源：先获准，再读取', 'Choose sources: permission before reading')),
            h('p', { className: 'soulheart-source-copy' }, L('未勾选的来源不会读取；拒绝后仍可在下面手动填写或选定副本。旧文件不会被修改或删除。', 'Unchecked sources are not read. After refusing you can still enter data or choose a copy manually. Old files are never changed or deleted.')),
            h('div', { className: 'soulheart-guide-grid' }, (view.adoption?.sources || []).map((source) => h('label', { className: 'soulheart-guide-card', key: source.id },
              h('span', { className: 'soulheart-guide-inline' },
                h('input', {
                  type: 'checkbox', id: `guide-adoption-source-${source.id}`, checked: allowedSources.includes(source.id), disabled: busy || !scope,
                  onChange: (event) => setAllowedSources((previous) => event.target.checked ? [...new Set([...previous, source.id])] : previous.filter((id) => id !== source.id)),
                }),
                h('strong', null, guideLocalized(source.label, lang))),
              h('p', null, `${L('范围：', 'Scope: ')}${guideLocalized(source.scope, lang)}`),
              h('p', null, `${L('用途：', 'Purpose: ')}${guideLocalized(source.purpose, lang)}`)))),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-adoption-scan', className: 'soulheart-button', disabled: busy || !scope, onClick: runAdoptionScan }, L('读取已勾选的来源', 'Read allowed sources'))),
            scan ? h('div', { id: 'guide-adoption-scan-result', className: 'soulheart-source-stack' },
              ...Object.entries(scan.results || {}).map(([id, result]) => h('div', { key: id, className: 'soulheart-migration-note' },
                h('strong', null, id),
                ` · ${guideDiffStatus(result.status, lang)}${result.reason ? ` · ${result.reason}` : ''}`,
                result.status === 'ok' && result.sources ? h('p', { className: 'soulheart-source-copy' }, `${L('来源', 'Sources')} ${result.sources.length} · ${L('锁定', 'locked')} ${result.lockedSourceCount || 0}`) : null,
                result.status === 'ok' && result.tasks ? h('p', { className: 'soulheart-source-copy' }, result.tasks.map((task) => `${task.title || task.id} (${task.status})`).join('；')) : null,
                result.status === 'ok' && result.data ? h('p', { className: 'soulheart-source-copy' }, `${result.data.sleepAt}–${result.data.wakeAt} (${L('只读', 'read-only')})`) : null,
                advanced ? h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify(result, null, 2)) : null)),
              h('p', { className: 'soulheart-source-copy' }, guideLocalized(scan.note, lang))) : null),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('原作息、心跳与定时任务：知道前提才接管', 'Routine, heartbeat and timers: prerequisites before takeover')),
            h('div', { className: 'soulheart-guide-row' },
              h('label', { className: 'soulheart-field-label', htmlFor: 'guide-adoption-routine-mode', style: { flex: '1 1 180px' } }, L('A 作息接入方式', 'A routine adoption')),
              h('select', {
                id: 'guide-adoption-routine-mode', className: 'soulheart-input soulheart-guide-grow', value: adoptionRoutine.mode, disabled: busy || !scope,
                onChange: (event) => setAdoptionRoutine({ ...adoptionRoutine, mode: event.target.value }),
              },
                h('option', { value: 'keep' }, L('保留现有 A 作息（默认）', 'Keep existing A routine (default)')),
                h('option', { value: 'import-legacy' }, L('把旧 rhythm 作息复制为 A 配置', 'Copy legacy rhythm into A')),
                h('option', { value: 'manual' }, L('手动填写新的 A 作息', 'Manually enter a new A routine')))),
            adoptionRoutine.mode === 'manual' ? h('div', { className: 'soulheart-guide-row' },
              h('input', { id: 'guide-adoption-routine-sleep', className: 'soulheart-input soulheart-guide-grow', type: 'time', 'aria-label': L('A 作息睡觉时间', 'A sleep time'), value: adoptionRoutine.sleepAt, disabled: busy || !scope, onChange: (event) => setAdoptionRoutine({ ...adoptionRoutine, sleepAt: event.target.value }) }),
              h('input', { id: 'guide-adoption-routine-wake', className: 'soulheart-input soulheart-guide-grow', type: 'time', 'aria-label': L('A 作息起床时间', 'A wake time'), value: adoptionRoutine.wakeAt, disabled: busy || !scope, onChange: (event) => setAdoptionRoutine({ ...adoptionRoutine, wakeAt: event.target.value }) })) : null,
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-adoption-view-options', className: 'soulheart-button', disabled: busy || !scope, onClick: previewAdoption }, L('查看原状、依赖与接管选项', 'View current state, dependencies and takeover options'))),
            responsibility ? h('div', { className: 'soulheart-source-stack' },
              h('p', { className: 'soulheart-source-copy' }, guideLocalized(responsibility.heartbeatActivation.note, lang)),
              h('p', { className: 'soulheart-migration-note' }, `${L('新心跳当前暂停：', 'New heartbeat paused: ')}${responsibility.heartbeatActivation.blockedReason}${responsibility.heartbeatActivation.manualVerificationRequired ? ` · ${L('需要人工核对', 'manual verification required')}` : ''}`),
              h('ul', { className: 'soulheart-list' }, ...(responsibility.heartbeatActivation.manualSteps || []).map((step, index) => h('li', { key: index }, step))),
              h('div', null, ...(responsibility.objects || []).map((entry) => {
                const optionsText = (entry.options || []).map((option) => `${option.id}:${option.available ? L('可用', 'available') : (option.reason || L('不可用', 'unavailable'))}${option.requiresVerification ? L('（需人工核对）', ' (verify manually)') : ''}`).join('； ');
                return h('div', { key: entry.id, className: 'soulheart-migration-note' },
                  h('strong', null, guideLocalized(entry.label, lang)), ' · ', optionsText);
              })),
              advanced ? h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify(responsibility, null, 2)) : null) : null),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('人设差异逐项预览：默认保留旧人设', 'Persona differences item by item: keep old by default')),
            h('p', { className: 'soulheart-source-copy' }, L('来源不明时不会套模板覆盖；锁定段落不会被覆盖或解锁。你可以手动提供候选，也可以先检查再选择。', 'Unknown sources are never overwritten with a template, and locked sections stay locked. You may supply candidates manually or check first.')),
            h('div', { className: 'soulheart-guide-grid' },
              h('div', { className: 'soulheart-guide-card' },
                h('h4', null, L('添加候选来源', 'Add candidate source')),
                h('input', { id: 'guide-adoption-source-label', className: 'soulheart-input', placeholder: L('名称，例如“旧口吻”', 'Label, e.g. old voice'), value: sourceDraft.label, disabled: busy || !scope, onChange: (event) => setSourceDraft({ ...sourceDraft, label: event.target.value }) }),
                h('input', { id: 'guide-adoption-source-key', className: 'soulheart-input', placeholder: L('段落 key（可选）', 'Section key (optional)'), value: sourceDraft.key, disabled: busy || !scope, onChange: (event) => setSourceDraft({ ...sourceDraft, key: event.target.value }) }),
                h('textarea', { id: 'guide-adoption-source-text', className: 'soulheart-guide-textarea', placeholder: L('候选原文', 'Candidate text'), value: sourceDraft.text, disabled: busy || !scope, onChange: (event) => setSourceDraft({ ...sourceDraft, text: event.target.value }) }),
                h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', id: 'guide-adoption-add-source', className: 'soulheart-button', disabled: busy || !scope, onClick: addCandidateSource }, L('加入候选来源', 'Add candidate source')))),
              h('div', { className: 'soulheart-guide-card' },
                h('h4', null, L('添加候选表达偏好', 'Add candidate preference')),
                h('textarea', { id: 'guide-adoption-preference-text', className: 'soulheart-guide-textarea', placeholder: L('一条表达偏好', 'One expression preference'), value: prefDraft, disabled: busy || !scope, onChange: (event) => setPrefDraft(event.target.value) }),
                h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', id: 'guide-adoption-add-preference', className: 'soulheart-button', disabled: busy || !scope, onClick: addCandidatePref }, L('加入候选偏好', 'Add candidate preference'))))),
            h('div', { className: 'soulheart-actions' },
              ...candidateSources.map((source) => h('label', { className: 'soulheart-guide-inline', key: source.candidateId },
                h('input', { type: 'checkbox', id: `guide-candidate-${source.candidateId}`, checked: selectedCandidates.includes(source.candidateId), disabled: busy || !scope, onChange: (event) => toggleCandidate(source.candidateId, event.target.checked) }),
                `${L('选入来源', 'Select source')}：${source.label}`,
                h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scope, onClick: () => { setCandidateSources((previous) => previous.filter((entry) => entry.candidateId !== source.candidateId)); setSelectedCandidates((previous) => previous.filter((entry) => entry !== source.candidateId)); } }, L('移除', 'Remove')))),
              ...candidatePrefs.map((preference) => h('label', { className: 'soulheart-guide-inline', key: preference.candidateId },
                h('input', { type: 'checkbox', id: `guide-candidate-${preference.candidateId}`, checked: selectedCandidates.includes(preference.candidateId), disabled: busy || !scope, onChange: (event) => toggleCandidate(preference.candidateId, event.target.checked) }),
                `${L('选入偏好', 'Select preference')}：${preference.text.slice(0, 60)}`,
                h('button', { type: 'button', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scope, onClick: () => { setCandidatePrefs((previous) => previous.filter((entry) => entry.candidateId !== preference.candidateId)); setSelectedCandidates((previous) => previous.filter((entry) => entry !== preference.candidateId)); } }, L('移除', 'Remove'))))),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-adoption-refresh', className: 'soulheart-button', disabled: busy || !scope, onClick: previewAdoption }, L('刷新差异并查看接入选项', 'Refresh differences and options')),
              h('button', { type: 'button', id: 'guide-adoption-plan', className: 'soulheart-button', disabled: busy || !scope, onClick: makeAdoptionPlan }, L('生成逐项接入方案', 'Create itemised adoption plan'))),
            adoptionPreview?.personaDiff?.length ? h('div', { id: 'guide-persona-diff', className: 'soulheart-source-stack' },
              h('h4', { className: 'soulheart-guide-subhead' }, L('差异（勾选后才加入本次方案）', 'Differences (tick to include in this plan)')),
              ...adoptionPreview.personaDiff.map((row) => h('label', { className: 'soulheart-guide-radio', key: row.candidateId },
                h('input', {
                  type: 'checkbox', id: `guide-diff-${row.candidateId}`, checked: selectedCandidates.includes(row.candidateId), disabled: busy || !scope || !row.selectable,
                  onChange: (event) => toggleCandidate(row.candidateId, event.target.checked),
                }),
                h('span', null, `${row.kind === 'source' ? L('来源', 'Source') : L('偏好', 'Preference')}「${row.label}」 · ${guideDiffStatus(row.status, lang)}${row.reason ? ` (${row.reason})` : ''}${row.summary ? ` — ${row.summary}` : ''}`))),
              advanced ? h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify(adoptionPreview.personaDiff, null, 2)) : null) : null),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('记忆：读取、写入、注入分别由谁负责', 'Memory: who reads, writes and injects')),
            h('div', { className: 'soulheart-guide-row' },
              h('label', { className: 'soulheart-field-label', htmlFor: 'guide-adoption-memory-mode', style: { flex: '1 1 180px' } }, L('接入方式（不直接写外部库）', 'Adoption mode (never edits external stores)')),
              h('select', { id: 'guide-adoption-memory-mode', className: 'soulheart-input soulheart-guide-grow', value: memoryMode, disabled: busy || !scope, onChange: (event) => setMemoryMode(event.target.value) },
                h('option', { value: 'keep-external' }, L('沿用外部记忆', 'Keep external memory')),
                h('option', { value: 'selected-copy' }, L('稍后用 H 导入我选定的副本', 'Import a selected copy via H later')),
                h('option', { value: 'native-h' }, L('直接使用原生 H', 'Use native H')))),
            h('div', { className: 'soulheart-actions' }, h('button', { type: 'button', id: 'guide-open-h', className: 'soulheart-button soulheart-button-quiet', disabled: !onGo, onClick: () => onGo('h') }, L('打开 H 记忆面板', 'Open H memory panel'))),
            h('div', { className: 'soulheart-guide-grid' }, (view.adoption?.memoryResponsibilities || []).map((row) => h('article', { className: 'soulheart-guide-card', key: row.id },
              h('h4', null, guideLocalized(row.label, lang)),
              h('p', null, `${L('读取：', 'Read: ')}${guideLocalized(row.readBy, lang)}`),
              h('p', null, `${L('写入：', 'Write: ')}${guideLocalized(row.writeBy, lang)}`),
              h('p', null, `${L('注入：', 'Inject: ')}${guideLocalized(row.injectBy, lang)}`),
              h('p', null, `${L('未知：', 'Unknown: ')}${guideLocalized(row.unknown, lang)}`)))),
            memoryState ? h('p', { className: 'soulheart-source-copy' }, `${L('本次选择：', 'This choice: ')}${guideLocalized(memoryState.note, lang)}`) : null,
            advanced && memoryState ? h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify(memoryState, null, 2)) : null)) : null,
        section === 'wish' ? h('div', null,
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('一句话许愿（只支持说明中的确定性短句）', 'One-sentence wish (documented deterministic phrases only)')),
            h('p', { className: 'soulheart-source-copy' }, L('自然语言交给宿主解释；没有模型时可用下面的表单完成同样的选择、预览、确认和回退。短句解析不声称是通用理解。', 'A capable Host may interpret natural language; without a model use the form below for the same choose/preview/confirm/undo. Short-phrase parsing is not general NLU.')),
            h('textarea', {
              id: 'guide-wish-text', className: 'soulheart-guide-textarea', value: wishText,
              placeholder: L('例如：把我的作息调晚一点，再把她的表达改得简短些。', 'Example: move my routine later and make her expression shorter.'),
              disabled: busy || !scope, onChange: (event) => setWishText(event.target.value),
            }),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-wish-preview', className: 'soulheart-button', disabled: busy || !scope || !wishText.trim(), onClick: () => previewWishFromText() }, L('解析并预览为一个方案', 'Parse and preview one plan'))),
            h('h4', { className: 'soulheart-guide-subhead' }, L('不靠模型的手动表单', 'Manual form without a model')),
            h('div', { className: 'soulheart-actions' },
              h('label', { className: 'soulheart-guide-inline' },
                h('input', { type: 'checkbox', id: 'guide-wish-form-routine', checked: wishModules.includes('routine'), disabled: busy || !scope, onChange: (event) => setWishModules((previous) => event.target.checked ? [...new Set([...previous, 'routine'])] : previous.filter((id) => id !== 'routine')) }),
                L('作息 A', 'Routine A')),
              h('label', { className: 'soulheart-guide-inline' },
                h('input', { type: 'checkbox', id: 'guide-wish-form-persona', checked: wishModules.includes('persona'), disabled: busy || !scope, onChange: (event) => setWishModules((previous) => event.target.checked ? [...new Set([...previous, 'persona'])] : previous.filter((id) => id !== 'persona')) }),
                L('表达偏好 I', 'Expression preference I')),
              h('label', { className: 'soulheart-guide-inline' },
                h('input', { type: 'checkbox', id: 'guide-wish-form-dream-pause', checked: wishModules.includes('dream-pause'), disabled: busy || !scope, onChange: (event) => setWishModules((previous) => event.target.checked ? [...new Set([...previous, 'dream-pause'])] : previous.filter((id) => id !== 'dream-pause')) }),
                L('今晚不记梦 B', 'No dream tonight B')),
              h('label', { className: 'soulheart-guide-inline' },
                h('input', { type: 'checkbox', id: 'guide-wish-form-plan-move', checked: wishModules.includes('plan-move'), disabled: busy || !scope, onChange: (event) => setWishModules((previous) => event.target.checked ? [...new Set([...previous, 'plan-move'])] : previous.filter((id) => id !== 'plan-move')) }),
                L('推明日计划 D', 'Move plan to tomorrow D')),
              h('label', { className: 'soulheart-guide-inline' },
                h('input', { type: 'checkbox', id: 'guide-wish-form-anniversary', checked: wishModules.includes('anniversary'), disabled: busy || !scope, onChange: (event) => setWishModules((previous) => event.target.checked ? [...new Set([...previous, 'anniversary'])] : previous.filter((id) => id !== 'anniversary')) }),
                L('满月纪念日 E', 'Monthly anniversary E'))),
            h('p', { className: 'soulheart-source-footnote' }, L('B/D/E 表单共用上方时区；B 与 D 的主体固定为心海（Agent）。纪念日必须由你明确选择主体，不会自动推断。', 'B/D/E forms share the time zone above; B and D belong to Soulheart (the Agent). The anniversary subject must be chosen explicitly and is never inferred.')),
            wishModules.includes('anniversary') ? h('div', { className: 'soulheart-diary-grid' },
              h('div', null,
                h('label', { className: 'soulheart-field-label', htmlFor: 'guide-wish-anniversary-subject' }, L('纪念日主体（必须明确选择）', 'Anniversary subject (explicit)')),
                h('select', {
                  id: 'guide-wish-anniversary-subject', className: 'soulheart-input', value: wishAnniversary.subject, disabled: busy || !scope,
                  onChange: (event) => setWishAnniversary({ ...wishAnniversary, subject: event.target.value }),
                },
                  h('option', { value: '' }, L('请选择主体', 'Choose subject')),
                  h('option', { value: 'user' }, L('用户', 'User')),
                  h('option', { value: 'agent' }, L('心海', 'Agent')),
                  h('option', { value: 'joint' }, L('共同', 'Joint')),
                  h('option', { value: 'third-party' }, L('第三方', 'Third party')))),
              h('div', null,
                h('label', { className: 'soulheart-field-label', htmlFor: 'guide-wish-anniversary-title' }, L('标题（可选；留空使用默认）', 'Title (optional; default if empty)')),
                h('input', {
                  id: 'guide-wish-anniversary-title', className: 'soulheart-input', value: wishAnniversary.title, disabled: busy || !scope,
                  onChange: (event) => setWishAnniversary({ ...wishAnniversary, title: event.target.value }),
                })),
              h('div', null,
                h('label', { className: 'soulheart-field-label', htmlFor: 'guide-wish-anniversary-start' }, L('满月起算日（可选，YYYY-MM-DD）', 'Monthly start date (optional, YYYY-MM-DD)')),
                h('input', {
                  id: 'guide-wish-anniversary-start', className: 'soulheart-input', type: 'date', value: wishAnniversary.startDate, disabled: busy || !scope,
                  onChange: (event) => setWishAnniversary({ ...wishAnniversary, startDate: event.target.value }),
                }))) : null,
            h('div', { className: 'soulheart-guide-row' },
              h('input', { id: 'guide-wish-routine-sleep', className: 'soulheart-input soulheart-guide-grow', type: 'time', 'aria-label': L('目标睡觉时间', 'Target sleep time'), value: wishRoutine.sleepAt, disabled: busy || !scope || !wishModules.includes('routine'), onChange: (event) => setWishRoutine({ ...wishRoutine, sleepAt: event.target.value }) }),
              h('input', { id: 'guide-wish-routine-wake', className: 'soulheart-input soulheart-guide-grow', type: 'time', 'aria-label': L('目标起床时间', 'Target wake time'), value: wishRoutine.wakeAt, disabled: busy || !scope || !wishModules.includes('routine'), onChange: (event) => setWishRoutine({ ...wishRoutine, wakeAt: event.target.value }) }),
              h('input', { id: 'guide-wish-preference', className: 'soulheart-input soulheart-guide-grow', type: 'text', 'aria-label': L('表达偏好', 'Expression preference'), placeholder: L('表达偏好文本', 'Expression preference text'), value: wishPreference, disabled: busy || !scope || !wishModules.includes('persona'), onChange: (event) => setWishPreference(event.target.value) })),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-wish-form-submit', className: 'soulheart-button', disabled: busy || !scope || wishModules.length === 0, onClick: submitWishForm }, L('手动生成一个跨模块预览', 'Preview one cross-module plan'))),
            advanced ? h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify({ phrases: view.phrases, wishText, answers, wishPreviewMode, wishModules, wishRoutine, wishPreference, wishAnniversary, timeZone }, null, 2)) : null),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('以后别这样了：先定位，再只改一项', 'Don’t do that again: locate first, then affect one item')),
            h('p', { className: 'soulheart-source-copy' }, L('只查看当前行为、最近操作或你明确选中的提醒。多个可能对象会让你选；找不到就说明，不会一口气关闭所有模块。', 'Only current behaviour, recent operations or a reminder you explicitly select are checked. Several matches require your choice; no match is explained and nothing is disabled wholesale.')),
            h('div', { className: 'soulheart-guide-row' },
              h('input', { id: 'guide-feedback-text', className: 'soulheart-input soulheart-guide-grow', value: feedbackText, disabled: busy || !scope, onChange: (event) => setFeedbackText(event.target.value) }),
              h('input', { id: 'guide-feedback-reason', className: 'soulheart-input soulheart-guide-grow', placeholder: L('可选：哪里让你不舒服', 'Optional: what was unhelpful'), value: feedbackReason, disabled: busy || !scope, onChange: (event) => setFeedbackReason(event.target.value) })),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-feedback-locate', className: 'soulheart-button', disabled: busy || !scope || !feedbackText.trim(), onClick: locateFeedback }, L('定位来源', 'Locate target'))),
            feedbackResult ? h('div', { id: 'guide-feedback-result', className: 'soulheart-source-stack' },
              h('p', { className: 'soulheart-source-copy' }, guideLocalized(feedbackResult.message, lang)),
              (feedbackResult.candidates || []).map((candidate) => h('label', { className: 'soulheart-guide-radio', key: candidate.id },
                h('input', { type: 'radio', name: 'guide-feedback-target', id: `guide-feedback-target-${candidate.id}`, checked: feedbackCandidateId === candidate.id, disabled: busy || !scope, onChange: () => setFeedbackCandidateId(candidate.id) }),
                h('span', null, `${guideLocalized(candidate.label, lang)} · ${guideLocalized(candidate.detail, lang) || candidate.actionLabel?.zh || ''}`))),
              (feedbackResult.candidates || []).length > 0 ? h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: 'guide-feedback-act', className: 'soulheart-button', disabled: busy || !feedbackCandidateId, onClick: actOnFeedback }, L('只处理选中的这一项', 'Act on this one item only')),
                h('button', { type: 'button', id: 'guide-feedback-record', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !feedbackCandidateId, onClick: recordFeedback }, L('记录这次明确不满（可能生成建议）', 'Record this explicit dissatisfaction'))) : null) : null,
            (view.feedback?.suggestions || []).length > 0 ? h('div', { id: 'guide-feedback-suggestions' },
              h('h4', { className: 'soulheart-guide-subhead' }, L('基于明确反馈的建议', 'Suggestions based on explicit feedback')),
              ...(view.feedback.suggestions || []).slice(0, 6).map((suggestion) => h('article', { className: 'soulheart-guide-card', key: suggestion.id },
                h('h4', null, `${guideLocalized(suggestion.label, lang)} · ${guideLocalized({ ignored: '已忽略', muted: '不再建议', delivered: '已通过 G 投递', gated: 'G 未投递', created: '已创建' }, lang)}`),
                h('p', null, guideLocalized(suggestion.explanation, lang)),
                suggestion.gateReason ? h('p', null, `${L('G 检查：', 'G check: ')}${suggestion.gateReason}`) : null,
                ['delivered', 'gated', 'created'].includes(suggestion.status) ? h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: `guide-suggestion-ignore-${suggestion.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scope, onClick: () => resolveSuggestion(suggestion.id, 'ignore') }, L('忽略', 'Ignore')),
                  h('button', { type: 'button', id: `guide-suggestion-mute-${suggestion.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scope, onClick: () => resolveSuggestion(suggestion.id, 'mute') }, L('以后不再建议', 'Never suggest again'))) : null))) : null),
          (view.agentProposals || []).length > 0 ? h('section', { className: 'soulheart-source-card', id: 'guide-agent-proposals' },
            h('h3', { className: 'soulheart-source-title' }, L('Agent 的待确认提案', 'Agent proposals awaiting your decision')),
            h('p', { className: 'soulheart-source-copy' }, L('Agent 可以表达偏好、协商并给替代方案，但不能确认、应用或否决你的直接停用、撤权、导出或管理数据。', 'The Agent may express preferences, negotiate and offer alternatives, but cannot confirm, apply, or veto your direct stop, revocation, export or data management.')),
            ...(view.agentProposals || []).map((proposal) => h('article', { className: 'soulheart-guide-card', key: proposal.planId },
              h('h4', null, guideLocalized(proposal.title, lang)),
              h('p', null, guideLocalized(proposal.summary, lang)),
              proposal.agentPreference ? h('p', null, `${L('偏好：', 'Preference: ')}${proposal.agentPreference}`) : null,
              (proposal.alternatives || []).length ? h('p', null, `${L('替代方案：', 'Alternatives: ')}${proposal.alternatives.join(' / ')}`) : null,
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: `guide-proposal-accept-${proposal.planId}`, className: 'soulheart-button', disabled: busy || !scope, onClick: () => acceptAgentPlan(proposal.planId) }, L('由我确认应用', 'I confirm and apply')),
                h('button', { type: 'button', id: `guide-proposal-reject-${proposal.planId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scope, onClick: () => rejectPlan(proposal.planId) }, L('拒绝', 'Reject')))))) : null,
          (view.plans || []).length > 0 ? h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('最近方案（只保留最小历史）', 'Recent plans (minimal history only)')),
            h('ul', { className: 'soulheart-list' }, ...(view.plans || []).slice(0, 8).map((entry) => h('li', { key: entry.planId },
              h('button', {
                type: 'button', id: `guide-plan-history-${entry.planId}`, className: 'soulheart-button soulheart-button-quiet',
                onClick: async () => { setPlan(entry); setSelectedIds((entry.items || []).filter((item) => item.selected !== false).map((item) => item.id)); setError(''); setNotice(''); },
              }, `${guideLocalized(entry.title, lang)} · ${guidePlanStatus(entry, lang)}`))))) : null) : null,
        section === 'exit' ? h('div', null,
          h('section', { className: 'soulheart-source-card' },
            h('div', { className: 'soulheart-guide-head' },
              h('h3', { className: 'soulheart-source-title' }, L('按自己的节奏长期使用，或完整退出', 'Use it for as long as you like, or exit completely')),
              view.exit.active ? h('span', { className: 'soulheart-guide-pill' }, view.exit.status) : null),
            h('p', { className: 'soulheart-source-copy' }, L('不会因长期未用自动停用或删除；可建议，由你决定。退出的最低条件是停止后续注入与心海所属活动，而不是隐藏卡片。', 'Nothing is disabled or deleted for inactivity; suggestions are yours to decide. Exit means stopping future injection and Soulheart-owned activities, not hiding cards.')),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-exit-preview', className: 'soulheart-button', disabled: busy || !scope, onClick: previewExit }, L('查看退出影响', 'Preview exit impact')),
              h('button', { type: 'button', id: 'guide-exit-export', className: 'soulheart-button', disabled: busy || !scope, onClick: exportExitData }, L('导出我的数据', 'Export my data')),
              view.exit.active ? h('button', { type: 'button', id: 'guide-exit-resume', className: 'soulheart-button soulheart-button-quiet', disabled: busy || !scope, onClick: resumeAfterExit }, L('重新打开引导（不恢复已撤授权）', 'Reopen guide (does not restore revoked grants)')) : null),
            h('label', { className: 'soulheart-guide-inline' },
              h('input', { type: 'checkbox', id: 'guide-exit-restore', checked: exitRestore, disabled: busy || !scope, onChange: (event) => {
                setExitRestore(event.target.checked); setExitPreview(null); setExitConfirm(false);
              } }),
              L('恢复本次仍可安全恢复的接入配置（后改项显示冲突，不覆盖）', 'Restore adoption configuration that is still safe to revert (changed items show conflicts)')),
            h('p', { className: 'soulheart-source-copy' }, L(
              '退出确认绑定当前预览；若预览后新增接入配置，所属活动仍会立即停止，但不会恢复未经展示的配置，并会要求重新查看退出影响。',
              'Exit confirmation is bound to the current preview. If adoption configuration is added afterward, owned activities still stop immediately, unseen recovery is skipped, and a fresh exit-impact preview is required.',
            )),
            exitPreview ? h('div', { id: 'guide-exit-preview-result', className: 'soulheart-source-stack' },
              h('h4', { className: 'soulheart-guide-subhead' }, L('将要停止', 'Will stop')),
              renderList(exitPreview.actions, (action) => `${action.id} · ${action.module}`),
              h('h4', { className: 'soulheart-guide-subhead' }, L('保留的数据（退出不自动删库）', 'Data kept (exit never clears it)')),
              renderList(exitPreview.retained, (entry) => guideLocalized(entry.label, lang)),
              exitPreview.restorablePlans?.length ? h('div', null,
                h('h4', { className: 'soulheart-guide-subhead' }, L('可恢复的接入配置', 'Recoverable adoption configuration')),
                ...exitPreview.restorablePlans.map((entry) => h('p', { key: entry.planId, className: 'soulheart-source-copy' },
                  `${guideLocalized(entry.title, lang)} · ${entry.items.filter((row) => row.status === 'available').length} ${L('项可恢复', 'restorable')} / ${entry.items.filter((row) => row.status === 'conflict').length} ${L('项冲突', 'conflicting')}${entry.originalScope && entry.originalScope.sessionId !== scope?.sessionId ? ` · ${L('来自原会话', 'from original session')} ${entry.originalScope.sessionId}` : ''}`))) : null,
              exitPreview.unfinished?.length ? h('div', null,
                h('h4', { className: 'soulheart-guide-subhead' }, L('未完成项（退出后仍会保留）', 'Unfinished items (kept after exit)')),
                h('p', { className: 'soulheart-source-copy' }, exitPreview.unfinished.map((entry) => entry.type === 'adoption-recovery'
                  ? `${L('接入恢复待处理', 'Adoption recovery pending')}:${entry.status} · ${L('原会话', 'original session')} ${entry.originalScope?.sessionId ?? '?'}`
                  : `${entry.type}${entry.status ? `:${entry.status}` : ''}${entry.count ? `×${entry.count}` : ''}`).join('；'))) : null,
              h('p', { className: 'soulheart-source-copy' }, guideLocalized(exitPreview.officialUninstall.note, lang)),
              h('pre', { className: 'soulheart-guide-pre' }, exitPreview.officialUninstall.command),
              advanced ? h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify(exitPreview, null, 2)) : null) : null,
            h('label', { className: 'soulheart-guide-inline' },
              h('input', { type: 'checkbox', id: 'guide-exit-confirm', checked: exitConfirm, disabled: busy || !scope, onChange: (event) => setExitConfirm(event.target.checked) }),
              L('我确认停止后续注入与心海所属活动；保留数据，不把它当成隐藏卡片。', 'I confirm stopping future injection and Soulheart-owned activities; data is kept and hiding cards is not exit.')),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'guide-exit-apply', className: 'soulheart-button', disabled: busy || !scope || !exitConfirm, onClick: applyExit }, L('让心海完全退出', 'Complete Soulheart exit'))),
            h('div', { className: 'soulheart-migration-note' },
              h('strong', null, `${L('官方卸载由宿主执行：', 'Actual uninstall is done by the Host: ')}`), ' ',
              h('code', null, view.install.uninstallCommand), ' ',
              h('button', { type: 'button', id: 'guide-copy-uninstall', className: 'soulheart-button soulheart-button-quiet', onClick: () => copyText(view.install.uninstallCommand, L('卸载命令', 'Uninstall command')) }, L('复制', 'Copy'))),
            exportText ? h('div', null,
              h('h4', { className: 'soulheart-guide-subhead' }, L('已生成的导出文本（也可手动复制）', 'Generated export text (also copy manually)')),
              h('textarea', { id: 'guide-export-text', className: 'soulheart-guide-textarea', readOnly: true, value: exportText, rows: 8 })) : null,
            view.exit.results?.length ? h('div', null,
              h('h4', { className: 'soulheart-guide-subhead' }, L('最近一次退出核对', 'Latest exit verification')),
              h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify({ status: view.exit.status, results: view.exit.results, verification: view.exit.verification }, null, 2))) : null)) : null);
    }

    function bdeTimeZone() {
      try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
    }
    function bdeLocalDateKey(value = new Date()) {
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) return '';
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }
    function bdeSplitTags(value) {
      return String(value || '').split(/[,，\n]+/).map((tag) => tag.trim()).filter(Boolean);
    }
    function bdeScopeFromDiary(data) {
      const context = data?.diaryContext;
      return context?.workspaceId && context?.sessionId
        ? { workspaceId: context.workspaceId, sessionId: context.sessionId, contextAudience: 'owner' } : null;
    }
    function bdeDateTimeLocalValue(value) {
      if (value === null || value === undefined || value === '') return '';
      const ms = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(ms)) return '';
      const date = new Date(ms);
      if (Number.isNaN(date.getTime())) return '';
      const pad = (part) => String(part).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    function bdeDownloadJson(filename, text) {
      try {
        const blob = new Blob([text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url; anchor.download = filename; anchor.rel = 'noopener';
        document.body.appendChild(anchor); anchor.click(); anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
      } catch { return false; }
    }
    function bdeConfirmedByLabel(confirmedBy, lang) {
      if (!confirmedBy || typeof confirmedBy !== 'object') return '';
      const parts = [];
      if (typeof confirmedBy.kind === 'string' && confirmedBy.kind) parts.push(confirmedBy.kind);
      if (typeof confirmedBy.id === 'string' && confirmedBy.id) parts.push(confirmedBy.id);
      if (typeof confirmedBy.via === 'string' && confirmedBy.via) {
        parts.push(lang === 'zh' ? `经由 ${confirmedBy.via}` : `via ${confirmedBy.via}`);
      }
      return parts.join(' · ');
    }
    function bdeInterruptionSummary(interrupt, lang) {
      if (!interrupt || typeof interrupt !== 'object') return '';
      const parts = [];
      if (typeof interrupt.kind === 'string' && interrupt.kind) parts.push(interrupt.kind);
      if (typeof interrupt.reasonText === 'string' && interrupt.reasonText) parts.push(interrupt.reasonText);
      else if (typeof interrupt.reason === 'string' && interrupt.reason && interrupt.reason !== interrupt.kind) {
        parts.push(interrupt.reason);
      }
      if (Number.isFinite(interrupt.atUtcMs)) parts.push(formatDateTime(interrupt.atUtcMs, lang));
      if (interrupt.progressBefore && typeof interrupt.progressBefore === 'object') {
        const text = typeof interrupt.progressBefore.text === 'string' && interrupt.progressBefore.text
          ? interrupt.progressBefore.text : '—';
        parts.push(`${lang === 'zh' ? '中断前进度' : 'progress before'}: ${text}`);
      }
      return parts.join(' · ');
    }
    function bdePlanInterruptionLine(plan, lang) {
      if (!plan || typeof plan !== 'object') return '';
      const parts = [];
      const summary = bdeInterruptionSummary(plan.interrupt, lang);
      if (summary) parts.push(summary);
      const known = plan.interrupt?.reasonText || '';
      const extra = plan.cancelReason || plan.pauseReason || plan.archiveReason || '';
      if (extra && extra !== known && !summary.includes(extra)) parts.push(extra);
      if (plan.previousStatus) parts.push(`${lang === 'zh' ? '原状态' : 'previous status'}: ${plan.previousStatus}`);
      return parts.join(' · ');
    }
    function bdeDatesPreviewForDisplay(preview, revealHidden) {
      if (!preview || revealHidden) return preview;
      const inner = preview.preview;
      if (!inner || typeof inner !== 'object') return preview;
      const before = inner.before;
      if (!before || typeof before !== 'object' || (before.hidden !== true && before.redacted !== true)) return preview;
      let copy;
      try { copy = JSON.parse(JSON.stringify(preview)); }
      catch { return { ...preview, preview: { ...inner, before: null, after: null, diff: null } }; }
      const redact = (record) => {
        if (!record || typeof record !== 'object') return;
        for (const key of ['title', 'note', 'localDraft']) {
          if (Object.prototype.hasOwnProperty.call(record, key)) record[key] = null;
        }
      };
      redact(copy.preview.before);
      redact(copy.preview.after);
      if (Array.isArray(copy.preview.diff)) {
        copy.preview.diff = copy.preview.diff.map((entry) => (
          entry && ['title', 'note', 'localDraft'].includes(entry.field)
            ? { ...entry, before: null, after: null, redacted: true }
            : entry
        ));
      }
      return copy;
    }
    function BdeRecentActions({ lang, prefix, actions, busy, onUndo, onVerify }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const [armedId, setArmedId] = React.useState('');
      const list = (Array.isArray(actions) ? actions : [])
        .filter((action) => action && typeof action.actionId === 'string' && action.status === 'applied')
        .slice(-10).reverse();
      return h('section', { className: 'soulheart-source-card', id: `${prefix}-recent-actions` },
        h('h3', { className: 'soulheart-source-title' }, L('最近操作 / 撤销', 'Recent actions / undo')),
        h('p', { className: 'soulheart-source-copy' }, L('只列出已应用的操作；撤销是不可逆的新变更，需要再次明确确认。若之后已有编辑，服务会拒绝覆盖。', 'Only applied actions are listed; undo is a new irreversible change and needs a second explicit confirmation. If later edits exist, the service refuses to overwrite them.')),
        list.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('还没有已应用的操作。', 'No applied actions yet.')) : null,
        ...list.map((action) => {
          const undoable = action.undoAvailable !== false;
          const appliedAt = Number.isFinite(action.appliedAtUtcMs) ? action.appliedAtUtcMs
            : (Number.isFinite(action.createdAtUtcMs) ? action.createdAtUtcMs : null);
          return h('div', { key: action.actionId, className: 'soulheart-guide-row', id: `${prefix}-action-${action.actionId}` },
            h('p', { className: 'soulheart-source-copy soulheart-guide-grow' },
              `${action.action || 'action'}${appliedAt !== null ? ` · ${formatDateTime(appliedAt, lang)}` : ''} · ${action.actionId}`),
            h('span', { className: 'soulheart-actions' },
              typeof onVerify === 'function' ? h('button', {
                type: 'button', id: `${prefix}-action-verify-${action.actionId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy,
                onClick: () => onVerify(action),
              }, L('核验', 'Verify')) : null,
              undoable
                ? (armedId === action.actionId
                  ? h('span', { className: 'soulheart-actions' },
                    h('button', {
                      type: 'button', id: `${prefix}-action-undo-confirm-${action.actionId}`, className: 'soulheart-button', disabled: busy,
                      onClick: async () => { setArmedId(''); if (typeof onUndo === 'function') await onUndo(action); },
                    }, L('确认撤销', 'Confirm undo')),
                    h('button', {
                      type: 'button', id: `${prefix}-action-undo-cancel-${action.actionId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy,
                      onClick: () => setArmedId(''),
                    }, L('取消', 'Cancel')))
                  : h('button', {
                    type: 'button', id: `${prefix}-action-undo-${action.actionId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy,
                    onClick: () => setArmedId(action.actionId),
                  }, L('撤销…', 'Undo…')))
                : h('span', { className: 'soulheart-guide-pill' }, L('不可撤销', 'Not undoable'))));
        }));
    }
    function BdeExportImport({ lang, prefix, rpcPrefix, call, fields, busy, onPreview, exportBlocked = false, exportBlockedNote = '' }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const rpc = rpcPrefix || prefix;
      const [exportText, setExportText] = React.useState('');
      const [importText, setImportText] = React.useState('');
      const [exporting, setExporting] = React.useState(false);
      const [localError, setLocalError] = React.useState('');
      const working = busy || exporting;
      async function exportBundle() {
        if (working || exportBlocked) return;
        if (!fields) { setLocalError(L('当前没有可信的作用域，无法导出。', 'No trusted scope is available; export is unavailable.')); return; }
        setExporting(true); setLocalError('');
        try {
          const result = await call(`${rpc}.export`, fields);
          if (!result?.ok) { setLocalError(`${L('导出失败', 'Export failed')}: ${result?.code || 'unknown'}`); return; }
          const pretty = JSON.stringify(result.bundle ?? null, null, 2);
          setExportText(pretty);
          bdeDownloadJson(`${prefix}-soulheart-export.json`, pretty);
        } catch (err) { setLocalError(err instanceof Error ? err.message : String(err)); }
        finally { setExporting(false); }
      }
      async function previewImport() {
        if (working) return;
        setLocalError('');
        let bundle;
        try { bundle = JSON.parse(importText); }
        catch { setLocalError(L('导入文本不是有效的 JSON。', 'The import text is not valid JSON.')); return; }
        if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
          setLocalError(L('导入内容必须是一个 JSON 对象。', 'The import must be a JSON object.'));
          return;
        }
        if (typeof onPreview === 'function') await onPreview(bundle);
      }
      return h('section', { className: 'soulheart-source-card', id: `${prefix}-export-import` },
        h('h3', { className: 'soulheart-source-title' }, L('本机导出 / 导入', 'Local export / import')),
        h('p', { className: 'soulheart-source-copy' }, L('只调用本机模块的导出与导入预览，不联网。导出内容由你主动触发并保存在本机；导入必须先预览，再由你明确确认。', 'Calls only this local module’s export and import preview, with no network. Export is owner-triggered and stays local; import must be previewed and explicitly confirmed.')),
        exportBlocked ? h('p', { className: 'soulheart-source-footnote' }, exportBlockedNote) : null,
        exportBlocked ? null : h('div', { className: 'soulheart-actions' },
          h('button', {
            type: 'button', id: `${prefix}-export`, className: 'soulheart-button', disabled: working || !fields, onClick: exportBundle,
          }, L('导出并显示 JSON', 'Export and show JSON')),
          exportText ? h('button', {
            type: 'button', id: `${prefix}-export-download`, className: 'soulheart-button soulheart-button-quiet', disabled: working,
            onClick: () => { if (!bdeDownloadJson(`${prefix}-soulheart-export.json`, exportText)) setLocalError(L('浏览器未允许自动下载，请手动复制上方文本。', 'The browser did not allow the download; copy the text above manually.')); },
          }, L('下载导出文件', 'Download export file')) : null),
        exportText && !exportBlocked ? h('textarea', {
          id: `${prefix}-export-json`, className: 'soulheart-guide-textarea', readOnly: true, rows: 5,
          'aria-label': L('导出 JSON', 'Export JSON'), value: exportText,
        }) : null,
        h('label', { className: 'soulheart-field-label', htmlFor: `${prefix}-import-json` }, L('粘贴导出 JSON 以预览导入', 'Paste export JSON to preview import')),
        h('textarea', {
          id: `${prefix}-import-json`, className: 'soulheart-guide-textarea', rows: 5,
          placeholder: L('粘贴本机导出文件的内容；不会自动写入。', 'Paste the local export file content; nothing is written automatically.'),
          value: importText, disabled: working, onChange: (event) => setImportText(event.target.value),
        }),
        h('div', { className: 'soulheart-actions' },
          h('button', {
            type: 'button', id: `${prefix}-import-preview`, className: 'soulheart-button', disabled: working || !importText.trim(), onClick: previewImport,
          }, L('预览导入（不写入）', 'Preview import (no write)'))),
        localError ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, localError) : null);
    }
    function BdePreviewPanel({ lang, preview, busy, onConfirm, onCancel, confirmId, cancelId }) {
      if (!preview) return null;
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const inner = preview.preview && typeof preview.preview === 'object' ? preview.preview : {};
      const warnings = Array.isArray(inner.warnings) ? inner.warnings : [];
      const pretty = (value) => {
        try { return JSON.stringify(value === undefined ? null : value, null, 2); } catch { return String(value); }
      };
      return h('section', { className: 'soulheart-source-card', role: 'region', 'aria-label': L('待确认预览', 'Preview awaiting confirmation') },
        h('h3', { className: 'soulheart-source-title' }, L('请核对这次变更', 'Review this change')),
        h('p', { className: 'soulheart-source-copy' }, `${L('动作', 'Action')}: ${preview.action || inner.action || ''} · ${L('确认前不会写入；过期或旧预览无效。', 'Nothing is written before confirmation; expired or superseded previews are invalid.')}`),
        warnings.length ? h('ul', { className: 'soulheart-list' }, warnings.map((warning, index) => h('li', { key: index }, typeof warning === 'string' ? warning : pretty(warning)))) : null,
        h('h4', { className: 'soulheart-guide-subhead' }, L('差异', 'Difference')),
        h('pre', { className: 'soulheart-guide-pre' }, pretty(inner.diff ?? null)),
        h('h4', { className: 'soulheart-guide-subhead' }, L('确认后的内容', 'After confirmation')),
        h('pre', { className: 'soulheart-guide-pre' }, pretty(inner.after ?? null)),
        h('div', { className: 'soulheart-actions' },
          h('button', { type: 'button', id: confirmId, className: 'soulheart-button', disabled: busy, onClick: onConfirm }, L('确认写入', 'Confirm write')),
          h('button', { type: 'button', id: cancelId, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: onCancel }, L('取消预览', 'Cancel preview'))));
    }

    function SleepPanel({ t, lang, data, call, onRefresh }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const diaryContext = data?.diaryContext ?? null;
      const noScope = L('当前没有可信的 Host 工作区作用域；请从已注册的工作区和会话打开。', 'No trusted Host workspace scope is available.');
      const [view, setView] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [preview, setPreview] = React.useState(null);
      const [timeZone, setTimeZone] = React.useState(bdeTimeZone);
      const [dreamText, setDreamText] = React.useState('');
      const [correctingId, setCorrectingId] = React.useState('');
      const [correctText, setCorrectText] = React.useState('');
      const [quality, setQuality] = React.useState('');
      const [wakeFeeling, setWakeFeeling] = React.useState('');
      const [correctSleep, setCorrectSleep] = React.useState({
        sessionId: '', start: '', startTz: '', end: '', endTz: '', quality: '', feeling: '', reason: '',
      });
      const [shareEditor, setShareEditor] = React.useState({ dreamId: '', text: '' });
      const [showAllSleepHistory, setShowAllSleepHistory] = React.useState(false);
      const loadSeq = React.useRef(0);
      const scopedFields = () => bdeScopeFromDiary(data);
      async function load() {
        const seq = ++loadSeq.current;
        const fields = scopedFields();
        setLoading(true); setError('');
        if (!fields) { setView(null); setError(noScope); setLoading(false); return; }
        try {
          const result = await call('sleep.view', fields);
          if (seq !== loadSeq.current) return;
          if (!result?.ok) { setView(null); setError(result?.code || 'sleep-view-failed'); return; }
          setView(result);
        } catch (err) {
          if (seq === loadSeq.current) { setView(null); setError(err instanceof Error ? err.message : String(err)); }
        } finally { if (seq === loadSeq.current) setLoading(false); }
      }
      React.useEffect(() => {
        setView(null); setPreview(null); setError(''); setNotice('');
        void load();
        return () => { loadSeq.current += 1; };
      }, [diaryContext?.workspaceId, diaryContext?.sessionId]);
      async function runPreview(action, input) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('sleep.preview', { ...fields, action, input });
          if (!result?.ok) { setError(result?.code || 'sleep-preview-failed'); return; }
          setPreview(result);
          setNotice(L('已生成预览，尚未写入；请核对差异后确认。', 'Preview created; nothing is written. Review the difference and confirm.'));
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function confirmPreview() {
        if (busy || !preview) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('sleep.apply', {
            ...fields, previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
          });
          if (!result?.ok) {
            setError(result?.code || 'sleep-apply-failed');
            if (['preview-not-found', 'preview-expired', 'preview-stale', 'stale-preview', 'preview-scope-mismatch', 'confirmation-token-invalid'].includes(result?.code)) setPreview(null);
            return;
          }
          setPreview(null);
          setNotice(L('已确认写入并回读刷新。', 'Confirmed, written and refreshed.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function cancelPreview() {
        const pending = preview;
        setPreview(null); setNotice('');
        if (!pending) return;
        const fields = scopedFields();
        if (!fields) return;
        try { await call('sleep.cancelPreview', { ...fields, previewId: pending.previewId }); } catch { /* the preview is already dropped locally */ }
      }
      async function undoAction(actionId) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('sleep.undo', { ...fields, actionId, confirm: true });
          if (!result?.ok) { setError(result?.code || 'sleep-undo-failed'); return; }
          setNotice(L('已撤销这次操作并已回读刷新。', 'That action was undone and the view was refreshed.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function verifyAction(actionId) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('sleep.verify', { ...fields, actionId });
          if (!result?.ok) { setError(result?.code || 'sleep-verify-failed'); return; }
          if (result.verified !== true) { setError(result?.code || 'sleep-verify-failed'); return; }
          setNotice(L('已核验：当前状态与操作后的记录一致。', 'Verified: the current state matches the recorded effect.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      function chooseCorrectSession(sessionId) {
        const list = Array.isArray(view?.sessions) ? view.sessions : [];
        const found = list.find((entry) => entry.id === sessionId)
          || (view?.currentSession?.id === sessionId ? view.currentSession : null);
        setCorrectSleep({
          sessionId,
          start: bdeDateTimeLocalValue(found?.startedAtUtcMs),
          startTz: found?.startTimeZone || '',
          end: bdeDateTimeLocalValue(found?.endedAtUtcMs),
          endTz: found?.endTimeZone || '',
          quality: found?.quality || '',
          feeling: found?.wakeFeeling || '',
          reason: '',
        });
      }
      function previewCorrectSleep() {
        if (!correctSleep.sessionId) { setError(L('请先选择要修正的睡眠记录。', 'Choose the sleep session to correct first.')); return; }
        const input = { sessionId: correctSleep.sessionId };
        if (correctSleep.start.trim()) {
          const startMs = new Date(correctSleep.start).getTime();
          if (!Number.isFinite(startMs)) { setError(L('开始时间格式无效。', 'The start time is invalid.')); return; }
          input.startedAtUtcMs = startMs;
        }
        if (correctSleep.startTz.trim()) input.startTimeZone = correctSleep.startTz.trim();
        if (correctSleep.end.trim()) {
          const endMs = new Date(correctSleep.end).getTime();
          if (!Number.isFinite(endMs)) { setError(L('结束时间格式无效。', 'The end time is invalid.')); return; }
          input.endedAtUtcMs = endMs;
        }
        if (correctSleep.endTz.trim()) input.endTimeZone = correctSleep.endTz.trim();
        if (correctSleep.quality.trim()) input.quality = correctSleep.quality;
        if (correctSleep.feeling.trim()) input.wakeFeeling = correctSleep.feeling;
        if (correctSleep.reason.trim()) input.reason = correctSleep.reason;
        return runPreview('correct-sleep', input);
      }
      const current = view?.currentSession ?? null;
      const tracking = view?.sleepTrackingEnabled === true;
      const sessions = Array.isArray(view?.sessions) ? view.sessions : [];
      const dreams = Array.isArray(view?.dreams) ? view.dreams : [];
      const lifeDreams = Array.isArray(view?.lifeDreams) ? view.lifeDreams : [];
      const sessionChoices = [...(current && !sessions.some((entry) => entry.id === current.id) ? [current] : []), ...sessions];
      const visibleSessions = showAllSleepHistory ? sessions.slice().reverse() : sessions.slice(-5).reverse();
      const actions = Array.isArray(view?.actions) ? view.actions : [];
      const legacy = view?.legacy ?? null;
      const tonight = view?.tonight && view.tonight.ok !== false ? view.tonight : null;
      const dreamLabels = (dream) => {
        const labels = [L('梦境', 'Dream')];
        labels.push(dream.simulated === true ? L('模拟', 'Simulated') : L('手动记录', 'Manual'));
        if (dream.fact === false || dream.contentIsReality === false) labels.push(L('想象内容，不是现实事实', 'Imagined content, not a reality fact'));
        if (dream.imagination === true) labels.push(L('想象标记', 'Imagination marked'));
        labels.push(dream.status === 'archived' ? L('已归档', 'Archived') : L('有效', 'Active'));
        const sourceKind = dream.source?.kind;
        if (sourceKind === 'life-simulated-dream') labels.push(L('来源：life 模拟梦', 'Source: life simulated dream'));
        else if (sourceKind === 'manual') labels.push(L('来源：手动录入', 'Source: manual entry'));
        return labels.join(' · ');
      };
      return h('div', { className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-sleep', 'aria-labelledby': 'soulheart-tab-button-sleep' },
        h('h2', { className: 'soulheart-section-title' }, t('tab.sleep')),
        h('p', { className: 'soulheart-section-sub' }, L('本地手动记录睡眠与梦；不读取或改写用户心情、记忆、人设或知识，也不需要心跳、模型或提醒授权。梦中的内容始终是想象，不是现实事实。', 'Local manual sleep and dream records; it never reads or writes mood, memory, persona or knowledge, and needs no heartbeat, model or reminder grant. Dream content is always imagination, never a reality fact.')),
        error ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'soulheart-message soulheart-message-ok', role: 'status' }, notice) : null,
        loading && !view ? h('p', { className: 'soulheart-source-copy' }, L('正在读取睡眠与梦记录…', 'Loading sleep and dream records…')) : null,
        view ? h('div', { className: 'soulheart-source-stack' },
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('睡眠时间线', 'Sleep timeline')),
            h('p', { className: 'soulheart-source-copy' }, `${L('睡眠记录', 'Sleep tracking')}: ${tracking ? L('开启', 'on') : L('关闭', 'off')} · ${current ? (current.needsConfirmation ? L('当前睡眠待确认', 'Current sleep needs confirmation') : L('当前有进行中的睡眠', 'Sleep in progress')) : L('当前没有进行中的睡眠', 'No sleep in progress')}`),
            current ? h('p', { className: 'soulheart-source-footnote' }, `${L('开始', 'Started')}: ${Number.isFinite(current.startedAtUtcMs) ? formatDateTime(current.startedAtUtcMs, lang) : '—'} · ${current.startTimeZone || '—'}${current.needsConfirmation ? ` · ${L('重启后没有证据，需你确认或手动修正', 'No evidence after restart; confirm or correct manually')}` : ''}`) : null,
            h('div', { className: 'soulheart-diary-grid' },
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-timezone' }, L('时区', 'Time zone')),
                h('input', { id: 'sleep-timezone', className: 'soulheart-input', value: timeZone, onChange: (e) => setTimeZone(e.target.value) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-quality' }, L('主观睡眠质量（可选）', 'Subjective sleep quality (optional)')),
                h('input', { id: 'sleep-quality', className: 'soulheart-input', value: quality, onChange: (e) => setQuality(e.target.value) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-wake-feeling' }, L('醒后感受（可选）', 'Feeling after waking (optional)')),
                h('input', { id: 'sleep-wake-feeling', className: 'soulheart-input', value: wakeFeeling, onChange: (e) => setWakeFeeling(e.target.value) }))),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'sleep-start', className: 'soulheart-button', disabled: busy, onClick: () => runPreview('start-sleep', { timeZone }) }, L('记录入睡', 'Start sleep')),
              h('button', { type: 'button', id: 'sleep-wake', className: 'soulheart-button', disabled: busy || !current, onClick: () => runPreview('wake-sleep', {
                timeZone, ...(quality.trim() ? { quality } : {}), ...(wakeFeeling.trim() ? { wakeFeeling } : {}),
              }) }, L('记录醒来', 'Wake / end sleep')),
              h('button', { type: 'button', id: 'sleep-toggle-tracking', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('set-sleep-enabled', { enabled: !tracking }) }, tracking ? L('关闭新的睡眠记录', 'Disable new sleep starts') : L('开启睡眠记录', 'Enable sleep tracking'))),
            h('p', { className: 'soulheart-source-footnote' }, L('重复点击入睡只返回现有会话；重启后保留开始证据但不会编造醒来时间。睡眠记录关闭后仍可醒来或修正。', 'Repeated start returns the existing session; after restart the start evidence is kept without inventing a wake time. Wake or correction remains available when new starts are disabled.')),
            sessions.length ? h('div', null,
              h('h4', { className: 'soulheart-guide-subhead' }, showAllSleepHistory ? L(`全部睡眠历史（${sessions.length} 条）`, `All sleep history (${sessions.length})`) : L('最近睡眠（最多 5 条）', 'Recent sleep sessions (up to 5)')),
              sessions.length > 5 ? h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: 'sleep-history-toggle', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setShowAllSleepHistory((value) => !value) }, showAllSleepHistory ? L('收起，仅显示最近 5 条', 'Collapse to the 5 most recent') : L(`显示全部 ${sessions.length} 条`, `Show all ${sessions.length}`))) : null,
              ...visibleSessions.map((session) => h('p', { key: session.id, className: 'soulheart-source-copy' },
                `${Number.isFinite(session.startedAtUtcMs) ? formatDateTime(session.startedAtUtcMs, lang) : '—'} → ${Number.isFinite(session.endedAtUtcMs) ? formatDateTime(session.endedAtUtcMs, lang) : L('进行中/待确认', 'open / pending')} · ${session.status || '—'}${Number.isFinite(session.durationMs) ? ` · ${Math.max(0, Math.round(session.durationMs / 60000))} ${L('分钟', 'min')}` : ''}${session.quality ? ` · ${L('质量', 'quality')}: ${session.quality}` : ''}${session.wakeFeeling ? ` · ${L('醒后', 'after waking')}: ${session.wakeFeeling}` : ''}`))) : null),
          h('section', { className: 'soulheart-source-card', id: 'sleep-correct-section' },
            h('h3', { className: 'soulheart-source-title' }, L('修正睡眠记录（需预览与确认）', 'Correct a sleep record (preview and confirm)')),
            h('p', { className: 'soulheart-source-copy' }, L('手动修正会保留审计记录，且不能撤销本次时间线修正。时间为浏览器本地时间，时区用于归属本地日期；留空表示不修改。', 'Manual corrections are audited and cannot themselves be undone. Times use the browser’s local time; the time zone controls the local date. Blank fields mean unchanged.')),
            sessionChoices.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('还没有可修正的睡眠记录。', 'No sleep session is available to correct yet.')) : h('div', null,
              h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-correct-session' }, L('选择睡眠记录', 'Choose sleep session')),
              h('select', {
                id: 'sleep-correct-session', className: 'soulheart-input', value: correctSleep.sessionId, disabled: busy,
                onChange: (event) => chooseCorrectSession(event.target.value),
              },
                h('option', { value: '' }, L('请选择', 'Choose')),
                ...sessionChoices.slice().reverse().map((session) => h('option', { key: session.id, value: session.id },
                  `${Number.isFinite(session.startedAtUtcMs) ? formatDateTime(session.startedAtUtcMs, lang) : '—'} → ${Number.isFinite(session.endedAtUtcMs) ? formatDateTime(session.endedAtUtcMs, lang) : L('进行中/待确认', 'open / pending')} · ${session.status || '—'}`))),
              correctSleep.sessionId ? h('div', null,
                h('div', { className: 'soulheart-diary-grid' },
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-correct-start' }, L('开始时间（浏览器本地时间）', 'Start time (browser local)')),
                    h('input', { id: 'sleep-correct-start', className: 'soulheart-input', type: 'datetime-local', value: correctSleep.start, onChange: (event) => setCorrectSleep({ ...correctSleep, start: event.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-correct-start-tz' }, L('开始时区', 'Start time zone')),
                    h('input', { id: 'sleep-correct-start-tz', className: 'soulheart-input', value: correctSleep.startTz, onChange: (event) => setCorrectSleep({ ...correctSleep, startTz: event.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-correct-end' }, L('结束时间（浏览器本地时间）', 'End time (browser local)')),
                    h('input', { id: 'sleep-correct-end', className: 'soulheart-input', type: 'datetime-local', value: correctSleep.end, onChange: (event) => setCorrectSleep({ ...correctSleep, end: event.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-correct-end-tz' }, L('结束时区', 'End time zone')),
                    h('input', { id: 'sleep-correct-end-tz', className: 'soulheart-input', value: correctSleep.endTz, onChange: (event) => setCorrectSleep({ ...correctSleep, endTz: event.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-correct-quality' }, L('主观质量（可选）', 'Subjective quality (optional)')),
                    h('input', { id: 'sleep-correct-quality', className: 'soulheart-input', value: correctSleep.quality, onChange: (event) => setCorrectSleep({ ...correctSleep, quality: event.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-correct-feeling' }, L('醒后感受（可选）', 'Feeling after waking (optional)')),
                    h('input', { id: 'sleep-correct-feeling', className: 'soulheart-input', value: correctSleep.feeling, onChange: (event) => setCorrectSleep({ ...correctSleep, feeling: event.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-correct-reason' }, L('修正原因（可选）', 'Correction reason (optional)')),
                    h('input', { id: 'sleep-correct-reason', className: 'soulheart-input', value: correctSleep.reason, onChange: (event) => setCorrectSleep({ ...correctSleep, reason: event.target.value }) }))),
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: 'sleep-correct-preview', className: 'soulheart-button', disabled: busy, onClick: previewCorrectSleep }, L('预览修正睡眠记录', 'Preview sleep correction')))) : null)),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('今晚不记梦', 'No dream recording tonight')),
            tonight ? h('p', { className: 'soulheart-source-copy' }, `${L('夜晚', 'Night')}: ${tonight.nightDate} · ${tonight.timeZone} · ${L('今晚不记梦', 'dream suppression')}: ${tonight.suppressionActive ? L('已生效', 'active') : L('未设置', 'not set')}${tonight.dreamRecordingAllowed === false ? ` · ${L('梦境记录当前被阻止', 'dream recording currently blocked')}` : ''}`) : h('p', { className: 'soulheart-source-copy' }, L('今晚的日期与时区暂不可用。', 'Tonight’s date and time zone are not available.')),
            h('p', { className: 'soulheart-source-copy' }, L('这只阻止今晚的自动模拟梦记录；不删除已保存的梦，也不阻止你手动保存梦境。A 的作息仅是可选参考（预计休息），不等于已记录入睡。', 'This suppresses only automatic simulated dream recording tonight; it never deletes saved dreams or blocks manual entries. Any A routine is an optional planned-rest reference, not recorded sleep.')),
            view.routineReference ? h('p', { className: 'soulheart-source-footnote' }, `${L('A 作息参考（预计，不是入睡证据）', 'A routine reference (planned, not sleep evidence)')}: ${view.routineReference.available ? `${view.routineReference.sleepAt}–${view.routineReference.wakeAt} · ${view.routineReference.timeZone}` : (view.routineReference.status || L('不可用', 'unavailable'))}`) : null,
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'sleep-tonight', className: 'soulheart-button', disabled: busy, onClick: () => runPreview('suppress-night', { timeZone }) }, L('预览：今晚不记梦', 'Preview: no dream tonight')),
              tonight?.suppressionActive ? h('button', { type: 'button', id: 'sleep-unsuppress', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('unsuppress-night', { timeZone }) }, L('预览：取消今晚不记梦', 'Preview: allow dreams tonight')) : null)),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('手动保存一个梦', 'Save a dream manually')),
            h('p', { className: 'soulheart-source-copy' }, L('写下你记得的梦中内容；记录会标注“梦境/想象内容，不是现实事实”。即使没有睡眠记录或今晚已设置不记梦，手动保存仍然可用。', 'Write the dream content you remember; records are labelled “dream / imagined content, not a reality fact”. Manual saving still works without a sleep session or when tonight’s dream recording is suppressed.')),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'sleep-new-dream', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setDreamText(''); setCorrectingId(''); setNotice(''); setError(''); } }, L('新建梦境草稿', 'New dream draft'))),
            h('label', { className: 'soulheart-field-label', htmlFor: 'sleep-dream-text' }, L('梦境内容', 'Dream content')),
            h('textarea', { id: 'sleep-dream-text', className: 'soulheart-guide-textarea', rows: 3, value: dreamText, disabled: busy, onChange: (e) => setDreamText(e.target.value) }),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'sleep-save-dream', className: 'soulheart-button', disabled: busy || !dreamText.trim(), onClick: () => runPreview('save-dream', { text: dreamText }) }, L('预览并保存梦境', 'Preview and save dream')))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('已保存的梦境', 'Saved dreams')),
            dreams.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('还没有保存的梦。梦境不会因容量或闲置被淘汰。', 'No dreams saved yet. Dreams are never evicted for capacity or idleness.')) : null,
            ...dreams.map((dream) => h('article', { className: 'soulheart-source-card', key: dream.id },
              h('p', { className: 'soulheart-source-copy' }, dream.text || ''),
              h('p', { className: 'soulheart-source-footnote' }, dreamLabels(dream)),
              h('p', { className: 'soulheart-source-footnote' }, `${Number.isFinite(dream.sourceTimeUtcMs) ? formatDateTime(dream.sourceTimeUtcMs, lang) : L('来源时间未记录', 'Source time not recorded')}${dream.status === 'archived' ? ` · ${L('已归档', 'Archived')}` : ''}`),
              dream.shareDraft && typeof dream.shareDraft.text === 'string' ? h('div', { id: `sleep-share-saved-${dream.id}` },
                h('p', { className: 'soulheart-source-footnote' }, L('本地分享草稿（只保存在 B；未发送，不调用 G，也没有外部投递）', 'Local share draft (stored only in B; not sent, no G call, no external delivery)')),
                h('p', { className: 'soulheart-source-copy' }, dream.shareDraft.text)) : null,
              shareEditor.dreamId === dream.id && dream.status !== 'archived' ? h('div', null,
                h('label', { className: 'soulheart-field-label', htmlFor: `sleep-share-text-${dream.id}` }, L('本地分享草稿文本（不是发送）', 'Local share draft text (not sent)')),
                h('textarea', { id: `sleep-share-text-${dream.id}`, className: 'soulheart-guide-textarea', rows: 2, value: shareEditor.text, onChange: (e) => setShareEditor({ ...shareEditor, text: e.target.value }) }),
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: `sleep-share-preview-${dream.id}`, className: 'soulheart-button', disabled: busy || !shareEditor.text.trim(), onClick: () => runPreview('prepare-share-draft', { dreamId: dream.id, text: shareEditor.text }) }, L('预览保存本地草稿', 'Preview local draft')),
                  h('button', { type: 'button', id: `sleep-share-cancel-${dream.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setShareEditor({ dreamId: '', text: '' }) }, L('取消', 'Cancel')))) : null,
              correctingId === dream.id ? h('div', null,
                h('label', { className: 'soulheart-field-label', htmlFor: `sleep-correct-text-${dream.id}` }, L('修正后的梦境内容', 'Corrected dream content')),
                h('textarea', { id: `sleep-correct-text-${dream.id}`, className: 'soulheart-guide-textarea', rows: 2, value: correctText, onChange: (e) => setCorrectText(e.target.value) }),
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: `sleep-correct-preview-${dream.id}`, className: 'soulheart-button', disabled: busy || !correctText.trim() || dream.status === 'archived', onClick: () => runPreview('correct-dream', { dreamId: dream.id, text: correctText }) }, L('预览修正', 'Preview correction')),
                  h('button', { type: 'button', id: `sleep-correct-cancel-${dream.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setCorrectingId(''); setCorrectText(''); } }, L('取消修正', 'Cancel correction')))) : null,
              h('div', { className: 'soulheart-actions' },
                dream.status === 'active' ? h('button', { type: 'button', id: `sleep-correct-${dream.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setCorrectingId(dream.id); setCorrectText(dream.text || ''); } }, L('修正', 'Correct')) : null,
                dream.status === 'active' ? h('button', { type: 'button', id: `sleep-share-draft-${dream.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setShareEditor({ dreamId: dream.id, text: typeof dream.shareDraft?.text === 'string' ? dream.shareDraft.text : (dream.text || '') }) }, L('准备本地分享草稿', 'Prepare local share draft')) : null,
                dream.status === 'archived'
                  ? h('button', { type: 'button', id: `sleep-restore-${dream.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('restore-dream', { dreamId: dream.id }) }, L('恢复', 'Restore'))
                  : h('button', { type: 'button', id: `sleep-archive-${dream.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('archive-dream', { dreamId: dream.id }) }, L('归档', 'Archive'))))),
            view.lifeDreamsStatus?.available === false ? h('p', { className: 'soulheart-source-copy' }, L(`life 模拟梦来源当前不可读（${view.lifeDreamsStatus.code || 'unknown'}）；已保存的梦不受影响。`, `The life simulated-dream source is unreadable (${view.lifeDreamsStatus.code || 'unknown'}); saved dreams are unaffected.`)) : null,
            lifeDreams.length ? h('div', null,
              h('h4', { className: 'soulheart-guide-subhead' }, L('最近的 life 模拟梦（只读）', 'Recent life simulated dreams (read-only)')),
              ...lifeDreams.slice(-5).reverse().map((dream) => h('article', { className: 'soulheart-source-card', key: `life-${dream.id}` },
                h('p', { className: 'soulheart-source-copy' }, dream.text || ''),
                h('p', { className: 'soulheart-source-footnote' }, `${L('life 模拟梦（只读；不是事实）', 'Life simulated dream (read-only; not fact)')} · ${L('模拟', 'Simulated')} · ${L('想象', 'Imagination')}`),
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: `sleep-save-life-${dream.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('save-life-dream', { lifeDreamId: dream.id }) }, L('复制保存到 B', 'Save a copy in B')))))) : null),
          legacy ? h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('旧 rhythm 字段（只读）', 'Legacy rhythm fields (read-only)')),
            h('p', { className: 'soulheart-source-copy' }, L('主体未确认；仅展示旧记录，不自动合并或改写。', 'Subject unconfirmed; legacy values are shown only and are never merged or rewritten.')),
            legacy.available ? h('div', null,
              h('p', { className: 'soulheart-source-copy' }, `${L('旧 dream', 'Legacy dream')}: ${legacy.dream || '—'}`),
              h('p', { className: 'soulheart-source-copy' }, `${L('旧 sleep_quality', 'Legacy sleep_quality')}: ${legacy.sleep_quality || '—'}`)) : h('p', { className: 'soulheart-source-copy' }, L(`旧记录不可用（${legacy.code || legacy.status || 'unavailable'}）。`, `Legacy records are unavailable (${legacy.code || legacy.status || 'unavailable'}).`))) : null,
          h(BdeRecentActions, { lang, prefix: 'sleep', actions, busy, onUndo: (action) => undoAction(action.actionId), onVerify: (action) => verifyAction(action.actionId) }),
          h(BdeExportImport, { lang, prefix: 'sleep', call, fields: scopedFields(), busy, onPreview: (bundle) => runPreview('import', { bundle }) }),
          h(BdePreviewPanel, { lang, preview, busy, onConfirm: confirmPreview, onCancel: cancelPreview, confirmId: 'sleep-preview-confirm', cancelId: 'sleep-preview-cancel' })
        ) : null);
    }

    function bdeNewPlanForm() {
      return { subject: '', title: '', kind: 'activity', date: bdeLocalDateKey(), timeZone: bdeTimeZone(), tags: '', note: '' };
    }
    function DaysPanel({ t, lang, data, call, onRefresh }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const diaryContext = data?.diaryContext ?? null;
      const noScope = L('当前没有可信的 Host 工作区作用域；请从已注册的工作区和会话打开。', 'No trusted Host workspace scope is available.');
      const [view, setView] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [preview, setPreview] = React.useState(null);
      const [planForm, setPlanForm] = React.useState(bdeNewPlanForm);
      const [selectedPlanId, setSelectedPlanId] = React.useState('');
      const [rescheduleDate, setRescheduleDate] = React.useState('');
      const [rescheduleTimeZone, setRescheduleTimeZone] = React.useState(bdeTimeZone());
      const [rescheduleTime, setRescheduleTime] = React.useState('');
      const [progressText, setProgressText] = React.useState('');
      const [attemptStatus, setAttemptStatus] = React.useState('attempted');
      const [attemptNote, setAttemptNote] = React.useState('');
      const [attemptSimulated, setAttemptSimulated] = React.useState(false);
      const [resultOutcome, setResultOutcome] = React.useState('succeeded');
      const [resultSource, setResultSource] = React.useState('manual-confirmed');
      const [resultNote, setResultNote] = React.useState('');
      const [newInterest, setNewInterest] = React.useState({ label: '', tags: '', progress: '' });
      const [editingInterestId, setEditingInterestId] = React.useState('');
      const [interestEdit, setInterestEdit] = React.useState({ label: '', tags: '', progress: '' });
      const [editingPlanId, setEditingPlanId] = React.useState('');
      const [planEdit, setPlanEdit] = React.useState({
        planId: '', title: '', kind: 'activity', date: '', endDate: '', time: '', timeZone: '', tags: '', note: '',
      });
      const [pauseReason, setPauseReason] = React.useState('');
      const [cancelReason, setCancelReason] = React.useState('');
      const [jRef, setJRef] = React.useState({ noteId: '', directionId: '', runId: '', sourceId: '' });
      const [lifeRef, setLifeRef] = React.useState({ eventId: '', entryId: '' });
      const [resultEvidenceNote, setResultEvidenceNote] = React.useState('');
      const [resultEvidenceDirection, setResultEvidenceDirection] = React.useState('');
      const [resultEvidenceService, setResultEvidenceService] = React.useState('j');
      const loadSeq = React.useRef(0);
      const scopedFields = () => bdeScopeFromDiary(data);
      async function load() {
        const seq = ++loadSeq.current;
        const fields = scopedFields();
        setLoading(true); setError('');
        if (!fields) { setView(null); setError(noScope); setLoading(false); return; }
        try {
          const result = await call('dayplan.view', { ...fields, options: { includeActions: true } });
          if (seq !== loadSeq.current) return;
          if (!result?.ok) { setView(null); setError(result?.code || 'dayplan-view-failed'); return; }
          setView(result);
        } catch (err) {
          if (seq === loadSeq.current) { setView(null); setError(err instanceof Error ? err.message : String(err)); }
        } finally { if (seq === loadSeq.current) setLoading(false); }
      }
      React.useEffect(() => {
        setView(null); setPreview(null); setError(''); setNotice('');
        void load();
        return () => { loadSeq.current += 1; };
      }, [diaryContext?.workspaceId, diaryContext?.sessionId]);
      async function runPreview(action, input) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('dayplan.preview', { ...fields, action, input });
          if (!result?.ok) { setError(result?.code || 'dayplan-preview-failed'); return; }
          setPreview(result);
          setNotice(L('已生成预览，尚未写入；请核对差异后确认。', 'Preview created; nothing is written. Review the difference and confirm.'));
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function confirmPreview() {
        if (busy || !preview) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('dayplan.apply', {
            ...fields, previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
          });
          if (!result?.ok) {
            setError(result?.code || 'dayplan-apply-failed');
            if (['preview-not-found', 'preview-expired', 'preview-stale', 'stale-preview', 'preview-scope-mismatch', 'confirmation-token-invalid'].includes(result?.code)) setPreview(null);
            return;
          }
          setPreview(null);
          setNotice(L('已确认写入并回读刷新。', 'Confirmed, written and refreshed.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function cancelPreview() {
        const pending = preview;
        setPreview(null); setNotice('');
        if (!pending) return;
        const fields = scopedFields();
        if (!fields) return;
        try { await call('dayplan.cancelPreview', { ...fields, previewId: pending.previewId }); } catch { /* local preview is already cleared */ }
      }
      async function decideProposal(proposal, accept) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call(accept ? 'dayplan.acceptProposal' : 'dayplan.rejectProposal', {
            ...fields, proposalId: proposal.proposalId, confirm: true,
          });
          if (!result?.ok) { setError(result?.code || (accept ? 'dayplan-accept-proposal-failed' : 'dayplan-reject-proposal-failed')); await load(); if (typeof onRefresh === 'function') onRefresh(); return; }
          setNotice(accept ? L('已由你确认并应用这份提案。', 'You confirmed and applied this proposal.') : L('已拒绝这份提案；计划没有改变。', 'Proposal rejected; plans are unchanged.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function undoAction(actionId) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('dayplan.undo', { ...fields, actionId, confirm: true });
          if (!result?.ok) { setError(result?.code || 'dayplan-undo-failed'); return; }
          setNotice(L('已撤销这次操作并已回读刷新。', 'That action was undone and the view was refreshed.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function verifyAction(actionId) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('dayplan.verify', { ...fields, actionId });
          if (!result?.ok || result.verified !== true) { setError(result?.code || 'dayplan-verify-failed'); return; }
          setNotice(L('已核验：当前状态与操作后的记录一致。', 'Verified: the current state matches the recorded effect.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      function loadInterest(interest) {
        setEditingInterestId(interest.interestId);
        setInterestEdit({
          label: interest.label || '',
          tags: Array.isArray(interest.tags) ? interest.tags.join(', ') : '',
          progress: interest.progress?.text || '',
        });
      }
      function previewNewInterest() {
        if (!newInterest.label.trim()) { setError(L('请填写兴趣名称。', 'Enter an interest label first.')); return; }
        return runPreview('create-interest', {
          label: newInterest.label.trim(), tags: bdeSplitTags(newInterest.tags),
          ...(newInterest.progress.trim() ? { progress: newInterest.progress } : {}),
        });
      }
      function previewInterestEdit(interest) {
        if (!interestEdit.label.trim()) { setError(L('兴趣名称不能为空。', 'The interest label cannot be empty.')); return; }
        return runPreview('edit-interest', {
          interestId: interest.interestId, label: interestEdit.label.trim(), tags: bdeSplitTags(interestEdit.tags),
        });
      }
      function previewInterestProgress(interest) {
        if (!interestEdit.progress.trim()) { setError(L('请填写进度文本。', 'Enter progress text first.')); return; }
        return runPreview('progress-interest', { interestId: interest.interestId, progress: interestEdit.progress });
      }
      const plans = Array.isArray(view?.plans) ? view.plans : [];
      const interests = Array.isArray(view?.interests) ? view.interests : [];
      const proposals = Array.isArray(view?.proposals) ? view.proposals : [];
      const attempts = Array.isArray(view?.attempts) ? view.attempts : [];
      const results = Array.isArray(view?.results) ? view.results : [];
      const actions = Array.isArray(view?.actions) ? view.actions : [];
      const legacy = view?.legacy ?? null;
      const todayKey = bdeLocalDateKey();
      const todayPlans = plans.filter((plan) => plan.status !== 'archived' && plan.date <= todayKey && (plan.endDate || plan.date) >= todayKey);
      const pendingProposals = proposals.filter((proposal) => proposal.status === 'pending-owner');
      const selectedPlan = plans.find((plan) => plan.planId === selectedPlanId) ?? null;
      const subjectLabels = { user: L('用户', 'User'), agent: L('心海', 'Agent'), joint: L('共同', 'Joint') };
      const statusLabels = { active: L('进行中', 'Active'), paused: L('已暂停', 'Paused'), completed: L('已完成', 'Completed'), cancelled: L('已取消', 'Cancelled'), archived: L('已归档', 'Archived') };
      const attemptLabels = { started: L('已开始', 'Started'), attempted: L('已尝试', 'Attempted'), completed: L('已完成', 'Completed'), failed: L('失败', 'Failed'), skipped: L('未运行', 'Skipped'), unknown: L('结果不明', 'Unknown') };
      function selectPlan(plan) {
        setSelectedPlanId(plan.planId);
        setRescheduleDate(plan.date || '');
        setRescheduleTimeZone(plan.timeZone || bdeTimeZone());
        setRescheduleTime(plan.time || '');
        setProgressText(plan.progress?.text || '');
        setEditingPlanId('');
        setPauseReason('');
        setCancelReason('');
        setJRef({ noteId: '', directionId: '', runId: '', sourceId: '' });
        setLifeRef({ eventId: '', entryId: '' });
      }
      function loadPlanEdit(plan) {
        selectPlan(plan);
        setEditingPlanId(plan.planId);
        setPlanEdit({
          planId: plan.planId,
          title: plan.title || '',
          kind: plan.kind || 'activity',
          date: plan.date || '',
          endDate: typeof plan.endDate === 'string' ? plan.endDate : '',
          time: typeof plan.time === 'string' ? plan.time : '',
          timeZone: plan.timeZone || bdeTimeZone(),
          tags: Array.isArray(plan.tags) ? plan.tags.join(', ') : '',
          note: plan.note || '',
        });
      }
      function previewPlanEdit() {
        if (!selectedPlan || editingPlanId !== selectedPlan.planId) return;
        const input = { planId: selectedPlan.planId };
        if (planEdit.title.trim() !== (selectedPlan.title || '')) input.title = planEdit.title.trim();
        if (planEdit.kind.trim() !== (selectedPlan.kind || '')) input.kind = planEdit.kind.trim();
        if (planEdit.date.trim() !== (selectedPlan.date || '')) input.date = planEdit.date.trim();
        const currentEnd = typeof selectedPlan.endDate === 'string' ? selectedPlan.endDate : '';
        const nextEnd = planEdit.endDate.trim();
        if (nextEnd !== currentEnd) input.endDate = nextEnd;
        const currentTime = typeof selectedPlan.time === 'string' ? selectedPlan.time : '';
        if (planEdit.time.trim() !== currentTime) input.time = planEdit.time.trim();
        if (planEdit.timeZone.trim() !== (selectedPlan.timeZone || '')) input.timeZone = planEdit.timeZone.trim();
        const currentTags = Array.isArray(selectedPlan.tags) ? selectedPlan.tags : [];
        const nextTags = bdeSplitTags(planEdit.tags);
        if (JSON.stringify(nextTags) !== JSON.stringify(currentTags)) input.tags = nextTags;
        if (planEdit.note.trim() !== (selectedPlan.note || '')) input.note = planEdit.note.trim();
        if (Object.keys(input).length === 1) {
          setError(L('没有可预览的修改。', 'There are no changes to preview.'));
          return;
        }
        return runPreview('edit-plan', input);
      }
      function previewPausePlan() {
        if (!selectedPlan || selectedPlan.status !== 'active') return;
        return runPreview('pause-plan', {
          planId: selectedPlan.planId, ...(pauseReason.trim() ? { reason: pauseReason } : {}),
        });
      }
      function previewCancelPlan(plan) {
        if (!plan || !['active', 'paused'].includes(plan.status)) return;
        const reason = plan.planId === selectedPlanId ? cancelReason.trim() : '';
        return runPreview('cancel-plan', { planId: plan.planId, ...(reason ? { reason } : {}) });
      }
      function previewLinkJ() {
        if (!selectedPlan) return;
        const input = { planId: selectedPlan.planId };
        if (jRef.noteId.trim()) input.noteId = jRef.noteId.trim();
        if (jRef.directionId.trim()) input.directionId = jRef.directionId.trim();
        if (jRef.runId.trim()) input.runId = jRef.runId.trim();
        if (jRef.sourceId.trim()) input.sourceId = jRef.sourceId.trim();
        if (Object.keys(input).length === 1) {
          setError(L('请至少填写一个 J 引用。', 'Enter at least one J reference.'));
          return;
        }
        return runPreview('link-j', input);
      }
      function previewLinkLife() {
        if (!selectedPlan) return;
        const input = { planId: selectedPlan.planId };
        if (lifeRef.eventId.trim()) input.eventId = lifeRef.eventId.trim();
        if (lifeRef.entryId.trim()) input.entryId = lifeRef.entryId.trim();
        if (Object.keys(input).length === 1) {
          setError(L('请填写 life event 或 entry 引用。', 'Enter a life event or entry reference.'));
          return;
        }
        return runPreview('link-life', input);
      }
      function previewResult() {
        if (!selectedPlan) return;
        if (resultSource === 'verified-local-readback') {
          if (!resultEvidenceNote.trim()) {
            setError(L('请填写 J 笔记 ID。', 'Enter a J note ID first.'));
            return;
          }
          return runPreview('record-result', {
            planId: selectedPlan.planId, outcome: resultOutcome, source: 'verified-local-readback',
            evidence: {
              service: resultEvidenceService.trim() || 'j', noteId: resultEvidenceNote.trim(),
              ...(resultEvidenceDirection.trim() ? { directionId: resultEvidenceDirection.trim() } : {}),
            },
            ...(resultNote.trim() ? { note: resultNote } : {}),
          });
        }
        return runPreview('record-result', {
          planId: selectedPlan.planId, outcome: resultOutcome, source: resultSource,
          simulated: resultSource === 'simulated', ...(resultNote.trim() ? { note: resultNote } : {}),
        });
      }
      function previewCreate() {
        return runPreview('create-plan', {
          subject: planForm.subject, title: planForm.title, kind: planForm.kind, date: planForm.date,
          timeZone: planForm.timeZone, tags: planForm.tags.split(/[,，\n]+/).map((tag) => tag.trim()).filter(Boolean), note: planForm.note,
        });
      }
      return h('div', { className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-days', 'aria-labelledby': 'soulheart-tab-button-days' },
        h('h2', { className: 'soulheart-section-title' }, t('tab.days')),
        h('p', { className: 'soulheart-section-sub' }, L('计划只是一条安排，创建它不授予执行权，也不会新建调度任务。手动记录尝试与结果；模拟永远不算成功，自动完成必须有可回读证据。旧 today_plan/pending 仅只读展示。', 'A plan is only an arrangement: creating it grants no execution permission and creates no schedule. Record attempts and results manually; simulation never counts as success and automatic completion needs read-back evidence. Legacy today_plan/pending stay read-only.')),
        error ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'soulheart-message soulheart-message-ok', role: 'status' }, notice) : null,
        loading && !view ? h('p', { className: 'soulheart-source-copy' }, L('正在读取小日子与计划…', 'Loading small days and plans…')) : null,
        view ? h('div', { className: 'soulheart-source-stack' },
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('今天与小日子', 'Today and small days')),
            todayPlans.length === 0 ? h('p', { className: 'soulheart-source-copy' }, plans.length === 0
              ? L('还没有计划。今天可以是空白的一天，不需要补造活动或完成率。', 'No plans yet. Today can be blank; no activity or completion metric is fabricated.')
              : L('今天没有安排；空白的一天也完全可以，不自动补造活动。', 'Nothing is scheduled today; a blank day is perfectly fine and no activity is invented.')) : h('p', { className: 'soulheart-source-copy' }, L(`今天有 ${todayPlans.length} 条计划。自动执行、连续打卡和完成率施压均不存在。`, `${todayPlans.length} plan(s) today. There is no automatic execution, streak pressure or completion-rate pressure.`)),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'days-new-plan', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setPlanForm(bdeNewPlanForm()); setNotice(''); setError(''); } }, L('清空新计划表单', 'Reset new-plan form'))),
            h('h4', { className: 'soulheart-guide-subhead' }, L('新建计划', 'New plan')),
            h('div', { className: 'soulheart-diary-grid' },
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-subject' }, L('主体（必选）', 'Subject (required)')),
                h('select', { id: 'days-plan-subject', className: 'soulheart-input', value: planForm.subject, onChange: (e) => setPlanForm({ ...planForm, subject: e.target.value }) },
                  h('option', { value: '' }, L('请选择主体', 'Choose subject')),
                  h('option', { value: 'user' }, subjectLabels.user), h('option', { value: 'agent' }, subjectLabels.agent), h('option', { value: 'joint' }, subjectLabels.joint))),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-title' }, L('标题', 'Title')),
                h('input', { id: 'days-plan-title', className: 'soulheart-input', value: planForm.title, onChange: (e) => setPlanForm({ ...planForm, title: e.target.value }) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-kind' }, L('类型', 'Kind')),
                h('select', { id: 'days-plan-kind', className: 'soulheart-input', value: planForm.kind, onChange: (e) => setPlanForm({ ...planForm, kind: e.target.value }) },
                  ...[['activity', L('活动', 'Activity')], ['rest', L('休息', 'Rest')], ['idle', L('发呆/留白', 'Idle / blank')], ['review', L('回顾', 'Review')], ['learning', L('学习', 'Learning')]].map(([value, label]) => h('option', { key: value, value }, label)))),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-date' }, L('日期', 'Date')),
                h('input', { id: 'days-plan-date', type: 'date', className: 'soulheart-input', value: planForm.date, onChange: (e) => setPlanForm({ ...planForm, date: e.target.value }) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-timezone' }, L('时区', 'Time zone')),
                h('input', { id: 'days-plan-timezone', className: 'soulheart-input', value: planForm.timeZone, onChange: (e) => setPlanForm({ ...planForm, timeZone: e.target.value }) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-tags' }, L('兴趣标签（逗号分隔）', 'Tags (comma-separated)')),
                h('input', { id: 'days-plan-tags', className: 'soulheart-input', value: planForm.tags, onChange: (e) => setPlanForm({ ...planForm, tags: e.target.value }) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-note' }, L('备注（可选）', 'Note (optional)')),
                h('input', { id: 'days-plan-note', className: 'soulheart-input', value: planForm.note, onChange: (e) => setPlanForm({ ...planForm, note: e.target.value }) }))),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'days-plan-preview', className: 'soulheart-button', disabled: busy, onClick: previewCreate }, L('预览新计划', 'Preview new plan')))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('计划列表', 'Plans')),
            plans.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('还没有计划。每个计划都有稳定标识、主体、日期和时区。', 'No plans yet. Every plan keeps a stable id, subject, date and time zone.')) : null,
            ...plans.map((plan) => {
              const planAttempts = attempts.filter((attempt) => attempt.planId === plan.planId);
              const planResults = results.filter((result) => result.planId === plan.planId);
              return h('article', { className: 'soulheart-source-card', key: plan.planId },
                h('p', { className: 'soulheart-source-copy' }, `${plan.title || L('未命名计划', 'Untitled plan')} · ${subjectLabels[plan.subject] || plan.subject} · ${plan.kind} · ${statusLabels[plan.status] || plan.status}`),
                h('p', { className: 'soulheart-source-footnote' }, `${plan.date || '—'}${plan.time ? ` ${plan.time}` : ''} · ${plan.timeZone || '—'} · ${L('标签', 'Tags')}: ${Array.isArray(plan.tags) && plan.tags.length ? plan.tags.join(' / ') : '—'}`),
                plan.progress?.text ? h('p', { className: 'soulheart-source-copy' }, `${L('进度', 'Progress')}: ${plan.progress.text}`) : null,
                bdePlanInterruptionLine(plan, lang) ? h('p', { className: 'soulheart-source-footnote' }, `${L('中断/取消信息', 'Interruption/cancellation')}: ${bdePlanInterruptionLine(plan, lang)}`) : null,
                planResults.length ? h('p', { className: 'soulheart-source-footnote' }, `${L('结果', 'Results')}: ${planResults.map((result) => `${result.outcome}/${result.source}${result.simulated ? `（${L('模拟', 'simulated')}）` : ''}${result.countsAsSuccess ? `（${L('计入成功', 'counts as success')}）` : ''}${result.verified ? `（${L('已核验', 'verified')}）` : ''}${result.confirmedBy ? `（${L('确认人', 'confirmed by')}: ${bdeConfirmedByLabel(result.confirmedBy, lang) || '—'}）` : ''}`).join('；')}`) : null,
                planAttempts.length ? h('p', { className: 'soulheart-source-footnote' }, `${L('尝试', 'Attempts')}: ${planAttempts.length} · ${planAttempts.slice(-2).map((attempt) => `${attempt.status}${attempt.simulated ? `（${L('模拟', 'simulated')}）` : ''}`).join('；')}`) : null,
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: `days-plan-select-${plan.planId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => selectPlan(plan) }, L('选择并编辑动作', 'Select for actions')),
                  h('button', { type: 'button', id: `days-plan-edit-${plan.planId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy || plan.status === 'archived', onClick: () => loadPlanEdit(plan) }, L('编辑计划', 'Edit plan')),
                  plan.status === 'active' ? h('button', { type: 'button', id: `days-plan-pause-${plan.planId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('pause-plan', { planId: plan.planId }) }, L('暂停', 'Pause')) : null,
                  plan.status === 'paused' ? h('button', { type: 'button', id: `days-plan-resume-${plan.planId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('resume-plan', { planId: plan.planId }) }, L('继续', 'Resume')) : null,
                  ['active', 'paused'].includes(plan.status) ? h('button', { type: 'button', id: `days-plan-cancel-${plan.planId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => previewCancelPlan(plan) }, L('取消计划', 'Cancel plan')) : null,
                  ['cancelled', 'archived'].includes(plan.status) ? h('button', { type: 'button', id: `days-plan-restore-${plan.planId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('restore-plan', { planId: plan.planId }) }, L('恢复计划', 'Restore plan')) : null,
                  plan.status !== 'archived' ? h('button', { type: 'button', id: `days-plan-archive-${plan.planId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('archive-plan', { planId: plan.planId }) }, L('归档计划', 'Archive plan')) : null));
            }),
            h('div', { className: 'soulheart-actions' },
              h('select', { id: 'days-plan-select', className: 'soulheart-input', value: selectedPlanId, onChange: (e) => { const found = plans.find((plan) => plan.planId === e.target.value); if (found) selectPlan(found); else setSelectedPlanId(''); } },
                h('option', { value: '' }, L('选择一项计划以改期/记录进度/尝试/结果', 'Choose a plan for reschedule/progress/attempt/result')),
                ...plans.map((plan) => h('option', { key: plan.planId, value: plan.planId }, `${plan.title || plan.planId} · ${plan.date || '—'} · ${statusLabels[plan.status] || plan.status}`)))),
            selectedPlan ? h('div', { className: 'soulheart-source-stack' },
              editingPlanId === selectedPlan.planId && selectedPlan.status !== 'archived' ? h('section', { className: 'soulheart-source-card', id: 'days-plan-edit-section' },
                h('h4', { className: 'soulheart-guide-subhead' }, L('编辑计划', 'Edit plan')),
                h('p', { className: 'soulheart-source-footnote' }, L('编辑不会修改主体，也不会提交 subject；只提交相对当前记录发生变化的字段。结束日期仅在原有值被清空或改写时提交。', 'Editing never changes the subject and never sends subject; only fields that differ from the current record are submitted. End date is sent only when changed or cleared from an existing value.')),
                h('div', { className: 'soulheart-diary-grid' },
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-edit-title' }, L('标题', 'Title')),
                    h('input', { id: 'days-plan-edit-title', className: 'soulheart-input', value: planEdit.title, disabled: busy, onChange: (e) => setPlanEdit({ ...planEdit, title: e.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-edit-kind' }, L('类型', 'Kind')),
                    h('select', { id: 'days-plan-edit-kind', className: 'soulheart-input', value: planEdit.kind, disabled: busy, onChange: (e) => setPlanEdit({ ...planEdit, kind: e.target.value }) },
                      ...[['activity', L('活动', 'Activity')], ['rest', L('休息', 'Rest')], ['idle', L('发呆/留白', 'Idle / blank')], ['review', L('回顾', 'Review')], ['learning', L('学习', 'Learning')]].map(([value, label]) => h('option', { key: value, value }, label)),
                      planEdit.kind && !['activity', 'rest', 'idle', 'review', 'learning'].includes(planEdit.kind) ? h('option', { value: planEdit.kind }, planEdit.kind) : null)),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-edit-date' }, L('日期', 'Date')),
                    h('input', { id: 'days-plan-edit-date', type: 'date', className: 'soulheart-input', value: planEdit.date, disabled: busy, onChange: (e) => setPlanEdit({ ...planEdit, date: e.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-edit-end-date' }, L('结束日期（可选）', 'End date (optional)')),
                    h('input', { id: 'days-plan-edit-end-date', type: 'date', className: 'soulheart-input', value: planEdit.endDate, disabled: busy, onChange: (e) => setPlanEdit({ ...planEdit, endDate: e.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-edit-time' }, L('时间（可选）', 'Time (optional)')),
                    h('input', { id: 'days-plan-edit-time', type: 'time', className: 'soulheart-input', value: planEdit.time, disabled: busy, onChange: (e) => setPlanEdit({ ...planEdit, time: e.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-edit-timezone' }, L('时区', 'Time zone')),
                    h('input', { id: 'days-plan-edit-timezone', className: 'soulheart-input', value: planEdit.timeZone, disabled: busy, onChange: (e) => setPlanEdit({ ...planEdit, timeZone: e.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-edit-tags' }, L('标签（逗号分隔）', 'Tags (comma-separated)')),
                    h('input', { id: 'days-plan-edit-tags', className: 'soulheart-input', value: planEdit.tags, disabled: busy, onChange: (e) => setPlanEdit({ ...planEdit, tags: e.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-edit-note' }, L('备注（可选）', 'Note (optional)')),
                    h('input', { id: 'days-plan-edit-note', className: 'soulheart-input', value: planEdit.note, disabled: busy, onChange: (e) => setPlanEdit({ ...planEdit, note: e.target.value }) }))),
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: 'days-plan-edit-preview', className: 'soulheart-button', disabled: busy, onClick: previewPlanEdit }, L('预览编辑计划', 'Preview plan edit')),
                  h('button', { type: 'button', id: 'days-plan-edit-cancel', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => setEditingPlanId('') }, L('取消编辑', 'Cancel edit')))) : null,
              h('section', { className: 'soulheart-source-card', id: 'days-plan-lifecycle-section' },
                h('h4', { className: 'soulheart-guide-subhead' }, L('生命周期', 'Lifecycle')),
                selectedPlan.status === 'active' ? h('div', null,
                  h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-pause-reason' }, L('暂停原因（可选）', 'Pause reason (optional)')),
                  h('div', { className: 'soulheart-actions' },
                    h('input', { id: 'days-plan-pause-reason', className: 'soulheart-input soulheart-guide-grow', value: pauseReason, disabled: busy, onChange: (e) => setPauseReason(e.target.value) }),
                    h('button', { type: 'button', id: 'days-plan-pause-preview', className: 'soulheart-button', disabled: busy, onClick: previewPausePlan }, L('预览暂停', 'Preview pause')))) : null,
                ['active', 'paused'].includes(selectedPlan.status) ? h('div', null,
                  h('label', { className: 'soulheart-field-label', htmlFor: 'days-plan-cancel-reason' }, L('取消原因（可选）', 'Cancel reason (optional)')),
                  h('input', { id: 'days-plan-cancel-reason', className: 'soulheart-input', value: cancelReason, disabled: busy, onChange: (e) => setCancelReason(e.target.value) }),
                  h('p', { className: 'soulheart-source-footnote' }, L('这个原因会用于该计划卡片上的“取消计划”；仍会先预览并确认。', 'This reason is used by the “Cancel plan” button on the plan card; it is still previewed and confirmed first.'))) : null,
                h('p', { className: 'soulheart-source-footnote' }, L('暂停、取消、恢复和归档都会先预览并确认；取消、恢复和归档按钮位于计划卡片上。', 'Pause, cancel, restore and archive all preview before confirmation; the cancel, restore and archive buttons are on the plan card.'))),
              h('section', { className: 'soulheart-source-card', id: 'days-link-j-section' },
                h('h4', { className: 'soulheart-guide-subhead' }, L('关联 J 引用（只存引用）', 'Link J references (store references only)')),
                h('p', { className: 'soulheart-source-footnote' }, L('只把引用 ID 写入计划，不读取 J 笔记、不发起学习、不调用模型。', 'Only reference IDs are stored on the plan; no J note is read, no learning is started and no model is called.')),
                h('div', { className: 'soulheart-diary-grid' },
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-link-j-note' }, L('J 笔记 ID', 'J note ID')),
                    h('input', { id: 'days-link-j-note', className: 'soulheart-input', value: jRef.noteId, disabled: busy, onChange: (e) => setJRef({ ...jRef, noteId: e.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-link-j-direction' }, L('J 方向 ID', 'J direction ID')),
                    h('input', { id: 'days-link-j-direction', className: 'soulheart-input', value: jRef.directionId, disabled: busy, onChange: (e) => setJRef({ ...jRef, directionId: e.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-link-j-run' }, L('J 学习 run ID', 'J learning run ID')),
                    h('input', { id: 'days-link-j-run', className: 'soulheart-input', value: jRef.runId, disabled: busy, onChange: (e) => setJRef({ ...jRef, runId: e.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-link-j-source' }, L('J 来源 ID', 'J source ID')),
                    h('input', { id: 'days-link-j-source', className: 'soulheart-input', value: jRef.sourceId, disabled: busy, onChange: (e) => setJRef({ ...jRef, sourceId: e.target.value }) }))),
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: 'days-link-j-preview', className: 'soulheart-button', disabled: busy || !(jRef.noteId.trim() || jRef.directionId.trim() || jRef.runId.trim() || jRef.sourceId.trim()), onClick: previewLinkJ }, L('预览关联 J 引用', 'Preview J reference link'))),
                Array.isArray(selectedPlan.jLinks) && selectedPlan.jLinks.length ? h('div', null,
                  h('h5', { className: 'soulheart-field-label' }, L('现有 J 引用', 'Existing J references')),
                  ...selectedPlan.jLinks.map((link, index) => h('p', { key: link.linkId || index, className: 'soulheart-source-footnote' },
                    [
                      link.noteId ? `note: ${link.noteId}` : '', link.directionId ? `direction: ${link.directionId}` : '',
                      link.runId ? `run: ${link.runId}` : '', link.sourceId ? `source: ${link.sourceId}` : '',
                    ].filter(Boolean).join(' · ') || link.linkId || '—'))) : null),
              h('section', { className: 'soulheart-source-card', id: 'days-link-life-section' },
                h('h4', { className: 'soulheart-guide-subhead' }, L('关联 life 引用（只读）', 'Link life references (read-only)')),
                h('p', { className: 'soulheart-source-footnote' }, L('只写入 event/entry 引用与只读观察；不会触发或消耗 life 机会，也不会执行任何 life 行动。', 'Only event/entry references and a read-only observation are linked; no life opportunity is triggered or consumed and no life action is executed.')),
                h('div', { className: 'soulheart-diary-grid' },
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-link-life-event' }, L('life event ID', 'Life event ID')),
                    h('input', { id: 'days-link-life-event', className: 'soulheart-input', value: lifeRef.eventId, disabled: busy, onChange: (e) => setLifeRef({ ...lifeRef, eventId: e.target.value }) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-link-life-entry' }, L('life entry ID', 'Life entry ID')),
                    h('input', { id: 'days-link-life-entry', className: 'soulheart-input', value: lifeRef.entryId, disabled: busy, onChange: (e) => setLifeRef({ ...lifeRef, entryId: e.target.value }) }))),
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: 'days-link-life-preview', className: 'soulheart-button', disabled: busy || !(lifeRef.eventId.trim() || lifeRef.entryId.trim()), onClick: previewLinkLife }, L('预览关联 life 引用', 'Preview life reference link'))),
                Array.isArray(selectedPlan.lifeLinks) && selectedPlan.lifeLinks.length ? h('div', null,
                  h('h5', { className: 'soulheart-field-label' }, L('现有 life 引用', 'Existing life references')),
                  ...selectedPlan.lifeLinks.map((link, index) => h('p', { key: link.linkId || index, className: 'soulheart-source-footnote' },
                    [
                      link.eventId ? `event: ${link.eventId}` : '', link.entryId ? `entry: ${link.entryId}` : '',
                      link.kind ? `kind: ${link.kind}` : '',
                    ].filter(Boolean).join(' · ') || link.linkId || '—'))) : null),
              h('h4', { className: 'soulheart-guide-subhead' }, L('改期', 'Reschedule')),
              h('div', { className: 'soulheart-guide-row' },
                h('input', { id: 'days-reschedule-date', type: 'date', className: 'soulheart-input', 'aria-label': L('改期日期', 'Reschedule date'), value: rescheduleDate, onChange: (e) => setRescheduleDate(e.target.value) }),
                h('input', { id: 'days-reschedule-timezone', className: 'soulheart-input', 'aria-label': L('改期时区', 'Reschedule time zone'), value: rescheduleTimeZone, onChange: (e) => setRescheduleTimeZone(e.target.value) }),
                h('input', { id: 'days-reschedule-time', type: 'time', className: 'soulheart-input', 'aria-label': L('改期时间', 'Reschedule time'), value: rescheduleTime, onChange: (e) => setRescheduleTime(e.target.value) })),
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: 'days-reschedule-preview', className: 'soulheart-button', disabled: busy || !rescheduleDate, onClick: () => runPreview('reschedule-plan', { planId: selectedPlan.planId, date: rescheduleDate, timeZone: rescheduleTimeZone, ...(rescheduleTime ? { time: rescheduleTime } : {}) }) }, L('预览改期', 'Preview reschedule'))),
              h('h4', { className: 'soulheart-guide-subhead' }, L('记录进度', 'Record progress')),
              h('textarea', { id: 'days-progress-text', className: 'soulheart-guide-textarea', rows: 2, value: progressText, disabled: busy, 'aria-label': L('进度', 'Progress'), onChange: (e) => setProgressText(e.target.value) }),
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: 'days-progress-preview', className: 'soulheart-button', disabled: busy || !progressText.trim(), onClick: () => runPreview('progress-plan', { planId: selectedPlan.planId, progress: progressText }) }, L('预览记录进度', 'Preview progress'))),
              h('h4', { className: 'soulheart-guide-subhead' }, L('记录尝试', 'Record attempt')),
              h('div', { className: 'soulheart-guide-row' },
                h('select', { id: 'days-attempt-status', className: 'soulheart-input', 'aria-label': L('尝试状态', 'Attempt status'), value: attemptStatus, onChange: (e) => setAttemptStatus(e.target.value) },
                  ...['started', 'attempted', 'completed', 'failed', 'skipped', 'unknown'].map((value) => h('option', { key: value, value }, attemptLabels[value]))),
                h('input', { id: 'days-attempt-note', className: 'soulheart-input', 'aria-label': L('尝试备注', 'Attempt note'), placeholder: L('备注（可选）', 'Note (optional)'), value: attemptNote, onChange: (e) => setAttemptNote(e.target.value) })),
              h('label', { className: 'soulheart-guide-inline' },
                h('input', { type: 'checkbox', checked: attemptSimulated, onChange: (e) => setAttemptSimulated(e.target.checked) }), L('这是模拟尝试（不算真实执行）', 'This is a simulated attempt (not real execution)')),
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: 'days-attempt-preview', className: 'soulheart-button', disabled: busy, onClick: () => runPreview('record-attempt', {
                  planId: selectedPlan.planId, occurrenceDate: selectedPlan.date, status: attemptStatus,
                  ...(attemptNote.trim() ? { note: attemptNote } : {}), simulated: attemptSimulated, source: attemptSimulated ? 'simulated' : 'manual',
                }) }, L('预览记录尝试', 'Preview attempt'))),
              h('h4', { className: 'soulheart-guide-subhead' }, L('记录结果', 'Record result')),
              h('div', { className: 'soulheart-guide-row' },
                h('select', { id: 'days-result-outcome', className: 'soulheart-input', 'aria-label': L('结果', 'Outcome'), value: resultOutcome, onChange: (e) => setResultOutcome(e.target.value) },
                  ...[['succeeded', L('成功', 'Succeeded')], ['failed', L('失败', 'Failed')], ['not-run', L('未运行', 'Not run')], ['unknown', L('结果不明', 'Unknown')], ['attempted', L('已尝试', 'Attempted')]].map(([value, label]) => h('option', { key: value, value }, label))),
                h('select', { id: 'days-result-source', className: 'soulheart-input', 'aria-label': L('结果来源', 'Result source'), value: resultSource, onChange: (e) => setResultSource(e.target.value) },
                  ...['manual-confirmed', 'simulated', 'verified-local-readback'].map((value) =>
                    h('option', { key: value, value },
                      value === 'manual-confirmed' ? L('用户手动确认', 'User manual confirmation')
                        : value === 'simulated' ? L('模拟（永不算成功）', 'Simulated (never success)')
                          : L('J 本地回读核验（核验通过才计成功）', 'J local read-back (counts as success only when verified)')
                    )
                  )
                ),
                h('input', { id: 'days-result-note', className: 'soulheart-input', 'aria-label': L('结果备注', 'Result note'), placeholder: L('备注（可选）', 'Note (optional)'), value: resultNote, onChange: (e) => setResultNote(e.target.value) })),
              resultSource === 'verified-local-readback' ? h('div', { id: 'days-result-evidence-fields' },
                h('p', { className: 'soulheart-source-footnote' }, L('只有本地 J 回读核验通过才可计为成功；失败或无法核验会按“结果不明”（unknown）记录，不会算成功。', 'Success counts only after local J read-back verification passes; failed or unverifiable evidence is recorded as unknown, not success.')),
                h('div', { className: 'soulheart-diary-grid' },
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-result-evidence-note' }, L('J 笔记 ID（必填）', 'J note ID (required)')),
                    h('input', { id: 'days-result-evidence-note', className: 'soulheart-input', value: resultEvidenceNote, disabled: busy, onChange: (e) => setResultEvidenceNote(e.target.value) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-result-evidence-direction' }, L('J 方向 ID（可选）', 'J direction ID (optional)')),
                    h('input', { id: 'days-result-evidence-direction', className: 'soulheart-input', value: resultEvidenceDirection, disabled: busy, onChange: (e) => setResultEvidenceDirection(e.target.value) })),
                  h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-result-evidence-service' }, L('核验服务（默认 j）', 'Verification service (default j)')),
                    h('input', { id: 'days-result-evidence-service', className: 'soulheart-input', value: resultEvidenceService, disabled: busy, onChange: (e) => setResultEvidenceService(e.target.value) })))) : null,
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: 'days-result-preview', className: 'soulheart-button', disabled: busy || (resultSource === 'verified-local-readback' && !resultEvidenceNote.trim()), onClick: previewResult }, L('预览记录结果', 'Preview result')))) : null),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('兴趣与暂停', 'Interests and pauses')),
            h('h4', { className: 'soulheart-guide-subhead' }, L('新建兴趣', 'New interest')),
            h('div', { className: 'soulheart-diary-grid' },
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-interest-new-label' }, L('名称', 'Label')),
                h('input', { id: 'days-interest-new-label', className: 'soulheart-input', value: newInterest.label, onChange: (event) => setNewInterest({ ...newInterest, label: event.target.value }) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-interest-new-tags' }, L('标签（逗号分隔）', 'Tags (comma-separated)')),
                h('input', { id: 'days-interest-new-tags', className: 'soulheart-input', value: newInterest.tags, onChange: (event) => setNewInterest({ ...newInterest, tags: event.target.value }) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'days-interest-new-progress' }, L('进度文本（可选）', 'Progress text (optional)')),
                h('input', { id: 'days-interest-new-progress', className: 'soulheart-input', value: newInterest.progress, onChange: (event) => setNewInterest({ ...newInterest, progress: event.target.value }) }))),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'days-interest-create-preview', className: 'soulheart-button', disabled: busy || !newInterest.label.trim(), onClick: previewNewInterest }, L('预览新建兴趣', 'Preview new interest'))),
            interests.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('还没有兴趣记录。', 'No interests recorded yet.')) : null,
            ...interests.map((interest) => h('article', { className: 'soulheart-source-card', key: interest.interestId },
              h('p', { className: 'soulheart-source-copy' }, `${interest.label} · ${interest.status === 'paused' ? L('已暂停', 'paused') : interest.status === 'archived' ? L('已归档', 'archived') : L('进行中', 'active')}`),
              h('p', { className: 'soulheart-source-footnote' }, `${L('标签', 'Tags')}: ${Array.isArray(interest.tags) && interest.tags.length ? interest.tags.join(' / ') : '—'}${interest.progress?.text ? ` · ${L('进度', 'Progress')}: ${interest.progress.text}` : ''}`),
              bdeInterruptionSummary(interest.interrupt, lang) ? h('p', { className: 'soulheart-source-footnote' }, `${L('中断快照', 'Interruption snapshot')}: ${bdeInterruptionSummary(interest.interrupt, lang)}`) : null,
              h('div', { className: 'soulheart-actions' },
                interest.status === 'paused'
                  ? h('button', { type: 'button', id: `days-interest-resume-${interest.interestId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('resume-interest', { interestId: interest.interestId }) }, L('继续兴趣', 'Resume interest'))
                  : interest.status === 'active' ? h('button', { type: 'button', id: `days-interest-pause-${interest.interestId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('pause-interest', { interestId: interest.interestId }) }, L('暂停兴趣', 'Pause interest')) : null,
                h('button', { type: 'button', id: `days-interest-edit-${interest.interestId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => loadInterest(interest) }, L('编辑兴趣', 'Edit interest'))),
              editingInterestId === interest.interestId ? h('div', null,
                h('label', { className: 'soulheart-field-label', htmlFor: `days-interest-edit-label-${interest.interestId}` }, L('名称', 'Label')),
                h('input', { id: `days-interest-edit-label-${interest.interestId}`, className: 'soulheart-input', value: interestEdit.label, onChange: (event) => setInterestEdit({ ...interestEdit, label: event.target.value }) }),
                h('label', { className: 'soulheart-field-label', htmlFor: `days-interest-edit-tags-${interest.interestId}` }, L('标签（逗号分隔）', 'Tags (comma-separated)')),
                h('input', { id: `days-interest-edit-tags-${interest.interestId}`, className: 'soulheart-input', value: interestEdit.tags, onChange: (event) => setInterestEdit({ ...interestEdit, tags: event.target.value }) }),
                h('label', { className: 'soulheart-field-label', htmlFor: `days-interest-edit-progress-${interest.interestId}` }, L('进度文本（使用“预览更新进度”）', 'Progress text (use “Preview progress update”)')),
                h('input', { id: `days-interest-edit-progress-${interest.interestId}`, className: 'soulheart-input', value: interestEdit.progress, onChange: (event) => setInterestEdit({ ...interestEdit, progress: event.target.value }) }),
                h('p', { className: 'soulheart-source-footnote' }, L('“预览编辑兴趣”更新名称与标签；“预览更新进度”只更新进度文本。', 'Preview interest edit updates label and tags; preview progress updates only the progress text.')),
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: `days-interest-edit-preview-${interest.interestId}`, className: 'soulheart-button', disabled: busy || !interestEdit.label.trim(), onClick: () => previewInterestEdit(interest) }, L('预览编辑兴趣', 'Preview interest edit')),
                  h('button', { type: 'button', id: `days-interest-progress-preview-${interest.interestId}`, className: 'soulheart-button', disabled: busy || !interestEdit.progress.trim(), onClick: () => previewInterestProgress(interest) }, L('预览更新进度', 'Preview progress update')),
                  h('button', { type: 'button', id: `days-interest-edit-cancel-${interest.interestId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setEditingInterestId(''); setInterestEdit({ label: '', tags: '', progress: '' }); } }, L('取消编辑', 'Cancel edit')))) : null))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('Agent 的待确认提案', 'Agent proposals awaiting your decision')),
            pendingProposals.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('没有待确认的计划提案。', 'No pending plan proposals.')) : null,
            ...pendingProposals.map((proposal) => h('article', { className: 'soulheart-source-card', key: proposal.proposalId },
              h('p', { className: 'soulheart-source-copy' }, `${L('动作', 'Action')}: ${proposal.action}${proposal.targetPlanId ? ` · ${L('目标', 'Target')}: ${proposal.targetPlanId}` : ''}`),
              proposal.rationale ? h('p', { className: 'soulheart-source-copy' }, `${L('理由', 'Rationale')}: ${proposal.rationale}`) : null,
              h('details', null, h('summary', { className: 'soulheart-field-label' }, L('查看提案参数', 'View proposal input')), h('pre', { className: 'soulheart-guide-pre' }, JSON.stringify(proposal.input ?? {}, null, 2))),
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: `days-proposal-accept-${proposal.proposalId}`, className: 'soulheart-button', disabled: busy, onClick: () => decideProposal(proposal, true) }, L('由我确认接受', 'Accept as owner')),
                h('button', { type: 'button', id: `days-proposal-reject-${proposal.proposalId}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => decideProposal(proposal, false) }, L('拒绝提案', 'Reject proposal'))))),
            h('p', { className: 'soulheart-source-footnote' }, L('Agent 只能留下待确认提案；不能替你确认、应用或撤销。接受后仍可逐项回退。', 'The Agent can only leave pending proposals; it cannot confirm, apply or undo for you. Accepted actions can still be reverted item by item.'))),
          legacy ? h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('旧 rhythm 字段（只读）', 'Legacy rhythm fields (read-only)')),
            h('p', { className: 'soulheart-source-copy' }, L('旧 today_plan / pending / next_question 主体未确认；不会自动导入或并入新计划。两边同时存在时请自行核对。', 'Legacy today_plan / pending / next_question have no confirmed subject; they are never imported into new plans. If both exist, review them side by side.')),
            legacy.available ? h('div', null,
              h('p', { className: 'soulheart-source-copy' }, `${L('旧 today_plan', 'Legacy today_plan')}: ${legacy.today_plan || '—'}`),
              h('p', { className: 'soulheart-source-copy' }, `${L('旧 pending', 'Legacy pending')}: ${Array.isArray(legacy.pending) && legacy.pending.length ? legacy.pending.join(' / ') : '—'}`),
              h('p', { className: 'soulheart-source-copy' }, `${L('旧 next_question', 'Legacy next_question')}: ${legacy.next_question || '—'}`)) : h('p', { className: 'soulheart-source-copy' }, L(`旧记录不可用（${legacy.code || 'unavailable'}）。`, `Legacy records are unavailable (${legacy.code || 'unavailable'}).`))) : null,
          h(BdeRecentActions, { lang, prefix: 'days', actions, busy, onUndo: (action) => undoAction(action.actionId), onVerify: (action) => verifyAction(action.actionId) }),
          h(BdeExportImport, { lang, prefix: 'days', rpcPrefix: 'dayplan', call, fields: scopedFields(), busy, onPreview: (bundle) => runPreview('import', { bundle }) }),
          h(BdePreviewPanel, { lang, preview, busy, onConfirm: confirmPreview, onCancel: cancelPreview, confirmId: 'days-preview-confirm', cancelId: 'days-preview-cancel' })
        ) : null);
    }

    function bdeNewEventForm() {
      return {
        subject: '', title: '', note: '', kind: 'yearly-anniversary',
        startDate: bdeLocalDateKey(), startTimeZone: bdeTimeZone(), startTime: '',
        repeat: 'yearly', feb29Policy: 'feb28', countMode: 'inclusive', every: '1', unit: 'month',
        reminderMode: 'record-only', reminderAt: '09:00', offsets: '',
        hidden: false, silent: false,
      };
    }
    function DatesPanel({ t, lang, data, call, onRefresh }) {
      const L = (zh, en) => lang === 'zh' ? zh : en;
      const diaryContext = data?.diaryContext ?? null;
      const noScope = L('当前没有可信的 Host 工作区作用域；请从已注册的工作区和会话打开。', 'No trusted Host workspace scope is available.');
      const [view, setView] = React.useState(null);
      const [candidates, setCandidates] = React.useState([]);
      const [loading, setLoading] = React.useState(true);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [preview, setPreview] = React.useState(null);
      const [revealHidden, setRevealHidden] = React.useState(false);
      const [eventForm, setEventForm] = React.useState(bdeNewEventForm);
      const [selectedEventId, setSelectedEventId] = React.useState('');
      const [changeStartDate, setChangeStartDate] = React.useState('');
      const [changeTimeZone, setChangeTimeZone] = React.useState(bdeTimeZone());
      const [skipDate, setSkipDate] = React.useState('');
      const [draftText, setDraftText] = React.useState('');
      const [editTitle, setEditTitle] = React.useState('');
      const [editNote, setEditNote] = React.useState('');
      const [reminderEdit, setReminderEdit] = React.useState({ reminderMode: 'record-only', reminderAt: '09:00', offsets: '' });
      const loadSeq = React.useRef(0);
      const scopedFields = () => bdeScopeFromDiary(data);
      async function load() {
        const seq = ++loadSeq.current;
        const fields = scopedFields();
        setLoading(true); setError('');
        if (!fields) { setView(null); setCandidates([]); setError(noScope); setLoading(false); return; }
        const options = { revealHidden };
        try {
          const result = await call('dates.view', { ...fields, options });
          if (seq !== loadSeq.current) return;
          if (!result?.ok) { setView(null); setCandidates([]); setError(result?.code || 'dates-view-failed'); return; }
          setView(result);
          const fallback = Array.isArray(result.candidates) ? result.candidates : [];
          try {
            const list = await call('dates.listCandidates', { ...fields, options });
            if (seq !== loadSeq.current) return;
            setCandidates(list?.ok && Array.isArray(list.candidates) ? list.candidates : fallback);
          } catch { if (seq === loadSeq.current) setCandidates(fallback); }
        } catch (err) {
          if (seq === loadSeq.current) { setView(null); setCandidates([]); setError(err instanceof Error ? err.message : String(err)); }
        } finally { if (seq === loadSeq.current) setLoading(false); }
      }
      React.useEffect(() => {
        setView(null); setPreview(null); setError(''); setNotice('');
        void load();
        return () => { loadSeq.current += 1; };
      }, [diaryContext?.workspaceId, diaryContext?.sessionId, revealHidden]);
      async function runPreview(action, input) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('dates.preview', { ...fields, action, input });
          if (!result?.ok) { setError(result?.code || 'dates-preview-failed'); return; }
          setPreview(result);
          setNotice(L('已生成预览，尚未写入；请核对差异后确认。', 'Preview created; nothing is written. Review the difference and confirm.'));
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function confirmPreview() {
        if (busy || !preview) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('dates.apply', {
            ...fields, previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirm: true,
          });
          if (!result?.ok) {
            setError(result?.code || 'dates-apply-failed');
            if (['preview-not-found', 'preview-expired', 'preview-stale', 'preview-scope-mismatch', 'preview-token-mismatch', 'revision-conflict', 'confirmation-token-invalid'].includes(result?.code)) setPreview(null);
            return;
          }
          setPreview(null);
          setNotice(L('已确认写入并回读刷新。', 'Confirmed, written and refreshed.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function cancelPreview() {
        const pending = preview;
        setPreview(null); setNotice('');
        if (!pending) return;
        const fields = scopedFields();
        if (!fields) return;
        try { await call('dates.cancelPreview', { ...fields, previewId: pending.previewId }); } catch { /* local preview is already cleared */ }
      }
      async function decideCandidate(candidate, accept) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call(accept ? 'dates.acceptCandidate' : 'dates.rejectCandidate', {
            ...fields, candidateId: candidate.id, confirm: true,
          });
          if (!result?.ok) { setError(result?.code || (accept ? 'dates-accept-candidate-failed' : 'dates-reject-candidate-failed')); await load(); if (typeof onRefresh === 'function') onRefresh(); return; }
          setNotice(accept ? L('已接受这份日期候选并创建记录。', 'Date candidate accepted and the record created.') : L('已拒绝这份日期候选。', 'Date candidate rejected.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function undoAction(actionId) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('dates.undo', { ...fields, actionId, confirm: true });
          if (!result?.ok) { setError(result?.code || 'dates-undo-failed'); return; }
          setNotice(L('已撤销这次操作并已回读刷新。', 'That action was undone and the view was refreshed.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      async function verifyAction(actionId) {
        if (busy) return;
        const fields = scopedFields();
        if (!fields) { setError(noScope); return; }
        setBusy(true); setError(''); setNotice('');
        try {
          const result = await call('dates.verify', { ...fields, actionId });
          if (!result?.ok || result.verified !== true) { setError(result?.code || 'dates-verify-failed'); return; }
          setNotice(L('已核验：当前状态与操作后的记录一致。', 'Verified: the current state matches the recorded effect.'));
          await load();
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
        finally { setBusy(false); }
      }
      function buildRule(form = eventForm) {
        if (form.kind === 'fixed-solar') {
          return {
            kind: 'fixed-solar', repeat: form.repeat === 'once' ? 'once' : 'yearly',
            ...(form.repeat === 'once' ? {} : { feb29Policy: form.feb29Policy }),
          };
        }
        if (form.kind === 'yearly-anniversary') return { kind: 'yearly-anniversary', feb29Policy: form.feb29Policy };
        if (form.kind === 'monthly') return { kind: 'monthly' };
        if (form.kind === 'hundred-day') return { kind: 'hundred-day', countMode: form.countMode === 'elapsed' ? 'elapsed' : 'inclusive' };
        return {
          kind: 'custom-interval', every: Number(form.every), unit: form.unit,
          ...(form.unit === 'year' ? { feb29Policy: form.feb29Policy } : {}),
        };
      }
      function buildReminder(form = eventForm) {
        const reminder = { mode: form.reminderMode, at: form.reminderAt || '09:00' };
        if (form.reminderMode === 'advance') {
          reminder.offsetsDays = String(form.offsets).split(/[,，\n]+/).map((item) => Number(item.trim())).filter((value) => Number.isInteger(value) && value > 0);
        }
        return reminder;
      }
      function previewCreate() {
        return runPreview('create-event', {
          subject: eventForm.subject, title: eventForm.title,
          ...(eventForm.note.trim() ? { note: eventForm.note } : {}),
          startDate: eventForm.startDate, startTimeZone: eventForm.startTimeZone,
          ...(eventForm.startTime ? { startTime: eventForm.startTime } : {}),
          rule: buildRule(), reminder: buildReminder(), hidden: Boolean(eventForm.hidden), silent: Boolean(eventForm.silent),
        });
      }
      const events = Array.isArray(view?.events) ? view.events : [];
      const actions = Array.isArray(view?.actions) ? view.actions : [];
      const hiddenTitleCount = events.filter((event) => event.hidden === true || event.redacted === true).length;
      const hiddenUnrevealed = !revealHidden && (Number(view?.hiddenCount) > 0 || hiddenTitleCount > 0);
      const pendingCandidates = candidates.filter((candidate) => candidate.status === 'pending');
      const selectedEvent = events.find((event) => event.id === selectedEventId) ?? null;
      const subjectLabels = { user: L('用户', 'User'), agent: L('心海', 'Agent'), joint: L('共同', 'Joint'), 'third-party': L('第三方', 'Third party') };
      const kindLabels = { 'fixed-solar': L('公历固定日', 'Fixed solar date'), 'yearly-anniversary': L('周年', 'Yearly anniversary'), monthly: L('满月/每月', 'Monthly / full moon'), 'hundred-day': L('百日', 'Hundred-day'), 'custom-interval': L('自定义间隔', 'Custom interval') };
      const statusLabels = { active: L('有效', 'Active'), paused: L('已暂停', 'Paused'), archived: L('已归档', 'Archived') };
      const reminderLabels = { 'record-only': L('仅记录', 'Record only'), quiet: L('安静纪念', 'Quiet'), advance: L('提前提醒', 'Advance reminder'), 'on-day': L('当天提醒', 'On-day reminder') };
      const safeEventTitle = (event) => (event.hidden === true && !revealHidden) || event.redacted === true
        ? L('已隐藏的纪念日', 'Hidden anniversary') : (event.title || L('未命名纪念日', 'Untitled anniversary'));
      const safeCandidateTitle = (candidate) => (candidate.hidden === true && !revealHidden) || candidate.redacted === true
        ? L('已隐藏的纪念日', 'Hidden anniversary') : (candidate.title || L('未命名纪念日', 'Untitled anniversary'));
      function selectEvent(event) {
        setSelectedEventId(event.id);
        setChangeStartDate(event.startDate || '');
        setChangeTimeZone(event.startTimeZone || bdeTimeZone());
        setSkipDate(event.nextOccurrence?.date || event.startDate || '');
        const readable = eventNoteVisible(event);
        setDraftText(typeof event.localDraft === 'string' && readable ? event.localDraft : '');
        setEditTitle(readable ? (event.title || '') : '');
        setEditNote(readable ? (event.note || '') : '');
        setReminderEdit({
          reminderMode: event.reminder?.mode || 'record-only',
          reminderAt: event.reminder?.at || '09:00',
          offsets: Array.isArray(event.reminder?.offsetsDays) ? event.reminder.offsetsDays.join(', ') : '',
        });
      }
      function toggleReveal() {
        if (revealHidden) {
          setDraftText('');
          setEditTitle('');
          setEditNote('');
          setPreview(null);
          setNotice('');
        }
        setRevealHidden((value) => !value);
      }
      function eventNoteVisible(event) {
        return !((event.hidden === true && !revealHidden) || event.redacted === true);
      }
      React.useEffect(() => {
        if (!revealHidden || !selectedEventId) return;
        const event = (Array.isArray(view?.events) ? view.events : []).find((entry) => entry.id === selectedEventId);
        if (!event) return;
        setEditTitle(event.title || '');
        setEditNote(event.note || '');
      }, [revealHidden, selectedEventId, view]);
      const previewForDisplay = bdeDatesPreviewForDisplay(preview, revealHidden);
      return h('div', { className: 'soulheart-section', role: 'tabpanel', id: 'soulheart-tab-dates', 'aria-labelledby': 'soulheart-tab-button-dates' },
        h('h2', { className: 'soulheart-section-title' }, t('tab.dates')),
        h('p', { className: 'soulheart-section-sub' }, L('公历日期与间隔均从保存的起点计算，不逐月漂移；不推断旧记录归属。提醒只走 G 的本地提醒中心，未授权时只保留日期。隐藏事件在普通列表与提醒中不显示标题。', 'Gregorian dates and intervals are computed from the saved start, never by iterating a clamped date; legacy records never get an inferred subject. Reminders use only G’s local reminder centre and stay dates-only without authorization. Hidden events never expose their titles in ordinary lists or reminders.')),
        error ? h('div', { className: 'soulheart-message soulheart-message-error', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'soulheart-message soulheart-message-ok', role: 'status' }, notice) : null,
        h('div', { className: 'soulheart-actions' },
          h('button', { type: 'button', id: 'dates-reveal-hidden', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: toggleReveal }, revealHidden ? L('恢复隐藏标题脱敏', 'Hide titles again') : L('显示隐藏标题（仅你可见）', 'Reveal hidden titles (owner only)')),
          view?.hiddenCount > 0 ? h('span', { className: 'soulheart-guide-pill' }, L(`隐藏 ${view.hiddenCount} 条`, `${view.hiddenCount} hidden`)) : null),
        h('p', { className: 'soulheart-source-footnote' }, revealHidden ? L('当前临时显示隐藏标题与草稿；切换后恢复脱敏。', 'Hidden titles and drafts are temporarily visible; toggle again to redact.') : L('隐藏标题与草稿保持脱敏；只有你主动揭示后才显示。', 'Hidden titles and drafts remain redacted until you explicitly reveal them.')),
        loading && !view ? h('p', { className: 'soulheart-source-copy' }, L('正在读取纪念日…', 'Loading anniversaries…')) : null,
        view ? h('div', { className: 'soulheart-source-stack' },
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('新建纪念日', 'New anniversary')),
            h('div', { className: 'soulheart-diary-grid' },
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'dates-subject' }, L('主体（必选）', 'Subject (required)')),
                h('select', { id: 'dates-subject', className: 'soulheart-input', value: eventForm.subject, onChange: (e) => setEventForm({ ...eventForm, subject: e.target.value }) },
                  h('option', { value: '' }, L('请选择主体', 'Choose subject')),
                  h('option', { value: 'user' }, subjectLabels.user), h('option', { value: 'agent' }, subjectLabels.agent),
                  h('option', { value: 'joint' }, subjectLabels.joint), h('option', { value: 'third-party' }, subjectLabels['third-party']))),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'dates-title' }, L('标题', 'Title')),
                h('input', { id: 'dates-title', className: 'soulheart-input', value: eventForm.title, onChange: (e) => setEventForm({ ...eventForm, title: e.target.value }) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'dates-kind' }, L('类型', 'Type')),
                h('select', { id: 'dates-kind', className: 'soulheart-input', value: eventForm.kind, onChange: (e) => setEventForm({ ...eventForm, kind: e.target.value }) },
                  ...Object.keys(kindLabels).map((value) => h('option', { key: value, value }, kindLabels[value])))),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'dates-start' }, L('起始日期', 'Start date')),
                h('input', { id: 'dates-start', type: 'date', className: 'soulheart-input', value: eventForm.startDate, onChange: (e) => setEventForm({ ...eventForm, startDate: e.target.value }) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'dates-tz' }, L('时区', 'Time zone')),
                h('input', { id: 'dates-tz', className: 'soulheart-input', value: eventForm.startTimeZone, onChange: (e) => setEventForm({ ...eventForm, startTimeZone: e.target.value }) })),
              h('div', null, h('label', { className: 'soulheart-field-label', htmlFor: 'dates-start-time' }, L('具体时刻（可选，和自然日期分开）', 'Start time (optional; separate from natural date)')),
                h('input', { id: 'dates-start-time', type: 'time', className: 'soulheart-input', value: eventForm.startTime, onChange: (e) => setEventForm({ ...eventForm, startTime: e.target.value }) }))),
            eventForm.kind === 'fixed-solar' ? h('div', { className: 'soulheart-guide-row' },
              h('label', { className: 'soulheart-field-label', htmlFor: 'dates-repeat' }, L('固定日重复', 'Fixed-date repeat')),
              h('select', { id: 'dates-repeat', className: 'soulheart-input', value: eventForm.repeat, onChange: (e) => setEventForm({ ...eventForm, repeat: e.target.value }) },
                h('option', { value: 'yearly' }, L('每年', 'Yearly')), h('option', { value: 'once' }, L('仅一次', 'Once')))) : null,
            (eventForm.kind === 'yearly-anniversary' || eventForm.kind === 'fixed-solar' && eventForm.repeat !== 'once' || eventForm.kind === 'custom-interval' && eventForm.unit === 'year')
              ? h('div', { className: 'soulheart-guide-row' },
                h('label', { className: 'soulheart-field-label', htmlFor: 'dates-feb29' }, L('2 月 29 日在非闰年的处理', 'Feb-29 policy in non-leap years')),
                h('select', { id: 'dates-feb29', className: 'soulheart-input', value: eventForm.feb29Policy, onChange: (e) => setEventForm({ ...eventForm, feb29Policy: e.target.value }) },
                  h('option', { value: 'feb28' }, L('2 月 28 日', 'February 28')), h('option', { value: 'mar01' }, L('3 月 1 日', 'March 1')), h('option', { value: 'leap-only' }, L('仅闰年', 'Leap years only')))) : null,
            eventForm.kind === 'hundred-day' ? h('div', { className: 'soulheart-guide-row' },
              h('label', { className: 'soulheart-field-label', htmlFor: 'dates-count-mode' }, L('百日计数方式（必须明确）', 'Hundred-day counting (must be explicit)')),
              h('select', { id: 'dates-count-mode', className: 'soulheart-input', value: eventForm.countMode, onChange: (e) => setEventForm({ ...eventForm, countMode: e.target.value }) },
                h('option', { value: 'inclusive' }, L('含起始日第 100 天（起始日 + 99 天）', 'Inclusive 100th day (start + 99 days)')),
                h('option', { value: 'elapsed' }, L('满 100 天（起始日 + 100 天）', 'Elapsed 100 days (start + 100 days)')))) : null,
            eventForm.kind === 'custom-interval' ? h('div', { className: 'soulheart-guide-row' },
              h('label', { className: 'soulheart-field-label', htmlFor: 'dates-every' }, L('每隔', 'Every')),
              h('input', { id: 'dates-every', type: 'number', min: 1, className: 'soulheart-input', value: eventForm.every, onChange: (e) => setEventForm({ ...eventForm, every: e.target.value }) }),
              h('select', { id: 'dates-unit', className: 'soulheart-input', 'aria-label': L('间隔单位', 'Interval unit'), value: eventForm.unit, onChange: (e) => setEventForm({ ...eventForm, unit: e.target.value }) },
                ...[['day', L('天', 'day(s)')], ['week', L('周', 'week(s)')], ['month', L('月', 'month(s)')], ['year', L('年', 'year(s)')]].map(([value, label]) => h('option', { key: value, value }, label)))) : null,
            h('div', { className: 'soulheart-guide-row' },
              h('label', { className: 'soulheart-field-label', htmlFor: 'dates-reminder-mode' }, L('提醒方式', 'Reminder mode')),
              h('select', { id: 'dates-reminder-mode', className: 'soulheart-input', value: eventForm.reminderMode, onChange: (e) => setEventForm({ ...eventForm, reminderMode: e.target.value }) },
                ...Object.keys(reminderLabels).map((value) => h('option', { key: value, value }, reminderLabels[value]))),
              h('input', { id: 'dates-reminder-at', type: 'time', className: 'soulheart-input', 'aria-label': L('提醒时间', 'Reminder time'), value: eventForm.reminderAt, onChange: (e) => setEventForm({ ...eventForm, reminderAt: e.target.value }) }),
              eventForm.reminderMode === 'advance' ? h('input', { id: 'dates-reminder-offsets', className: 'soulheart-input', 'aria-label': L('提前天数', 'Advance days'), placeholder: L('提前天数，如 1,3,7', 'Days before, e.g. 1,3,7'), value: eventForm.offsets, onChange: (e) => setEventForm({ ...eventForm, offsets: e.target.value }) }) : null),
            h('div', { className: 'soulheart-guide-row' },
              h('label', { className: 'soulheart-guide-inline' }, h('input', { id: 'dates-hidden', type: 'checkbox', checked: eventForm.hidden, onChange: (e) => setEventForm({ ...eventForm, hidden: e.target.checked }) }), L('隐藏标题/备注/草稿（普通列表与提醒不显示）', 'Hide title/note/draft (ordinary lists and reminders redact them)')),
              h('label', { className: 'soulheart-guide-inline' }, h('input', { id: 'dates-silent', type: 'checkbox', checked: eventForm.silent, onChange: (e) => setEventForm({ ...eventForm, silent: e.target.checked }) }), L('静默：不产生提醒', 'Silent: no reminders'))),
            h('label', { className: 'soulheart-field-label', htmlFor: 'dates-note' }, L('备注（可选）', 'Note (optional)')),
            h('input', { id: 'dates-note', className: 'soulheart-input', value: eventForm.note, onChange: (e) => setEventForm({ ...eventForm, note: e.target.value }) }),
            h('div', { className: 'soulheart-actions' },
              h('button', { type: 'button', id: 'dates-new-event', className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => { setEventForm(bdeNewEventForm()); setNotice(''); setError(''); } }, L('清空新纪念日表单', 'Reset new-event form')),
              h('button', { type: 'button', id: 'dates-event-preview', className: 'soulheart-button', disabled: busy, onClick: previewCreate }, L('预览新纪念日', 'Preview new anniversary')))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('纪念日列表', 'Anniversaries')),
            events.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('还没有纪念日。同日多条记录会独立存在，不会互相覆盖。', 'No anniversaries yet. Multiple events on the same day remain independent.')) : null,
            ...events.map((event) => h('article', { className: 'soulheart-source-card', key: event.id },
              h('p', { className: 'soulheart-source-copy' }, `${safeEventTitle(event)} · ${subjectLabels[event.subject] || event.subject} · ${kindLabels[event.rule?.kind] || event.rule?.kind || '—'} · ${statusLabels[event.status] || event.status}`),
              h('p', { className: 'soulheart-source-footnote' }, `${L('起点', 'Start')}: ${event.startDate}${event.startTime ? ` ${event.startTime}` : ''} · ${event.startTimeZone} · ${L('提醒', 'Reminder')}: ${reminderLabels[event.reminder?.mode] || event.reminder?.mode || '—'}${event.hidden ? ` · ${L('已隐藏', 'hidden')}` : ''}${event.silent ? ` · ${L('静默', 'silent')}` : ` · ${L('非静默', 'not silent')}`}${event.reminderEligible ? ` · ${L('可纳入 G 提醒', 'eligible for G')}` : ''}`),
              event.algorithmLabel ? h('p', { className: 'soulheart-source-footnote' }, `${L('算法', 'Algorithm')}: ${event.algorithmLabel}`) : null,
              h('p', { className: 'soulheart-source-footnote' }, `${L('下一次', 'Next')}: ${event.nextOccurrence?.date || '—'}${Array.isArray(event.occurrences) && event.occurrences.length ? ` · ${L('后续', 'Upcoming')}: ${event.occurrences.slice(0, 4).map((item) => item.date).join('、')}` : ''}`),
              eventNoteVisible(event) && event.note ? h('p', { className: 'soulheart-source-copy' }, `${L('备注', 'Note')}: ${event.note}`) : null,
              eventNoteVisible(event) && event.localDraft ? h('p', { className: 'soulheart-source-copy' }, `${L('本地草稿（未发送）', 'Local draft (not sent)')}: ${event.localDraft}`) : null,
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: `dates-event-select-${event.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => selectEvent(event) }, L('选择并编辑动作', 'Select for actions')),
                event.status === 'active' ? h('button', { type: 'button', id: `dates-pause-${event.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('pause-event', { id: event.id }) }, L('暂停', 'Pause')) : null,
                event.status === 'paused' ? h('button', { type: 'button', id: `dates-resume-${event.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('resume-event', { id: event.id }) }, L('继续', 'Resume')) : null,
                h('button', { type: 'button', id: `dates-hide-${event.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('set-hidden', { id: event.id, hidden: event.hidden !== true }) }, event.hidden ? L('取消隐藏', 'Unhide') : L('隐藏', 'Hide')),
                event.status !== 'archived' ? h('button', { type: 'button', id: `dates-set-silent-${event.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('set-silent', { id: event.id, silent: !event.silent }) }, event.silent ? L('取消静默', 'Turn off silent') : L('设为静默', 'Set silent')) : null,
                event.status !== 'archived'
                  ? h('button', { type: 'button', id: `dates-archive-${event.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('archive-event', { id: event.id }) }, L('归档', 'Archive'))
                  : h('button', { type: 'button', id: `dates-restore-${event.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => runPreview('restore-event', { id: event.id }) }, L('恢复', 'Restore'))))),
            h('div', { className: 'soulheart-actions' },
              h('select', { id: 'dates-event-select', className: 'soulheart-input', value: selectedEventId, onChange: (e) => { const found = events.find((event) => event.id === e.target.value); if (found) selectEvent(found); else setSelectedEventId(''); } },
                h('option', { value: '' }, L('选择一条纪念日以改起点/跳过本次/准备草稿', 'Choose an event for start change/skip/draft')),
                ...events.map((event) => h('option', { key: event.id, value: event.id }, `${safeEventTitle(event)} · ${event.startDate}`)))),
            selectedEvent && eventNoteVisible(selectedEvent) ? h('div', { className: 'soulheart-source-stack' },
              h('p', { className: 'soulheart-source-footnote' }, `${L('状态', 'Status')}: ${statusLabels[selectedEvent.status] || selectedEvent.status} · ${L('静默', 'Silent')}: ${selectedEvent.silent ? L('是（不产生提醒）', 'yes (no reminders)') : L('否（按提醒设置）', 'no (follows reminder settings)')}`),
              h('section', { className: 'soulheart-source-card', id: 'dates-edit-section' },
                h('h4', { className: 'soulheart-guide-subhead' }, L('编辑标题与备注', 'Edit title and note')),
                h('p', { className: 'soulheart-source-footnote' }, L('只提交 id、title、note；主体不可修改，也不会发送 subject。', 'Only id, title and note are submitted; the subject is immutable and subject is never sent.')),
                h('label', { className: 'soulheart-field-label', htmlFor: 'dates-edit-title' }, L('标题', 'Title')),
                h('input', { id: 'dates-edit-title', className: 'soulheart-input', value: editTitle, disabled: busy, onChange: (e) => setEditTitle(e.target.value) }),
                h('label', { className: 'soulheart-field-label', htmlFor: 'dates-edit-note' }, L('备注', 'Note')),
                h('textarea', { id: 'dates-edit-note', className: 'soulheart-guide-textarea', rows: 2, value: editNote, disabled: busy, onChange: (e) => setEditNote(e.target.value) }),
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: 'dates-edit-preview', className: 'soulheart-button', disabled: busy || !editTitle.trim(), onClick: () => runPreview('edit-event', { id: selectedEvent.id, title: editTitle, note: editNote }) }, L('预览编辑标题与备注', 'Preview title/note edit')))),
              h('section', { className: 'soulheart-source-card', id: 'dates-edit-reminder-section' },
                h('h4', { className: 'soulheart-guide-subhead' }, L('调整提醒', 'Adjust reminder')),
                h('div', { className: 'soulheart-guide-row' },
                  h('label', { className: 'soulheart-field-label', htmlFor: 'dates-edit-reminder-mode' }, L('提醒方式', 'Reminder mode')),
                  h('select', { id: 'dates-edit-reminder-mode', className: 'soulheart-input', value: reminderEdit.reminderMode, disabled: busy, onChange: (e) => setReminderEdit({ ...reminderEdit, reminderMode: e.target.value }) },
                    ...Object.keys(reminderLabels).map((value) => h('option', { key: value, value }, reminderLabels[value]))),
                  h('input', { id: 'dates-edit-reminder-at', type: 'time', className: 'soulheart-input', 'aria-label': L('提醒时间', 'Reminder time'), value: reminderEdit.reminderAt, disabled: busy, onChange: (e) => setReminderEdit({ ...reminderEdit, reminderAt: e.target.value }) }),
                  h('input', { id: 'dates-edit-reminder-offsets', className: 'soulheart-input', 'aria-label': L('提前天数', 'Advance days'), placeholder: L('仅提前提醒使用，如 1,3,7', 'Only for advance mode, e.g. 1,3,7'), disabled: busy || reminderEdit.reminderMode !== 'advance', value: reminderEdit.offsets, onChange: (e) => setReminderEdit({ ...reminderEdit, offsets: e.target.value }) })),
                h('div', { className: 'soulheart-actions' },
                  h('button', { type: 'button', id: 'dates-edit-reminder-preview', className: 'soulheart-button', disabled: busy, onClick: () => runPreview('set-reminder', { id: selectedEvent.id, reminder: buildReminder(reminderEdit) }) }, L('预览调整提醒', 'Preview reminder change'))),
                h('p', { className: 'soulheart-source-footnote' }, L('只发送 id 与 reminder（mode/at/offsetsDays）；不会发送 title、note 或 rule。', 'Only id and reminder (mode/at/offsetsDays) are sent; title, note and rule are never included.'))),
              h('h4', { className: 'soulheart-guide-subhead' }, L('更改起点（先预览影响）', 'Change start (preview impact first)')),
              h('div', { className: 'soulheart-guide-row' },
                h('input', { id: 'dates-change-start', type: 'date', className: 'soulheart-input', 'aria-label': L('新起点日期', 'New start date'), value: changeStartDate, onChange: (e) => setChangeStartDate(e.target.value) }),
                h('input', { id: 'dates-change-tz', className: 'soulheart-input', 'aria-label': L('新起点时区', 'New start time zone'), value: changeTimeZone, onChange: (e) => setChangeTimeZone(e.target.value) })),
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: 'dates-change-start-preview', className: 'soulheart-button', disabled: busy || !changeStartDate, onClick: () => runPreview('change-start', { id: selectedEvent.id, startDate: changeStartDate, startTimeZone: changeTimeZone, rule: selectedEvent.rule }) }, L('预览改起点', 'Preview start change'))),
              h('h4', { className: 'soulheart-guide-subhead' }, L('跳过这一次', 'Skip this occurrence')),
              h('div', { className: 'soulheart-guide-row' },
                h('input', { id: 'dates-skip-date', type: 'date', className: 'soulheart-input', 'aria-label': L('要跳过的日期', 'Occurrence date to skip'), value: skipDate, onChange: (e) => setSkipDate(e.target.value) })),
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: 'dates-skip-preview', className: 'soulheart-button', disabled: busy || !skipDate, onClick: () => runPreview('skip-occurrence', { id: selectedEvent.id, occurrenceDate: skipDate }) }, L('预览跳过本次', 'Preview skip'))),
              h('h4', { className: 'soulheart-guide-subhead' }, L('准备本地文字草稿（不发送）', 'Prepare local text draft (not sent)')),
              h('textarea', { id: 'dates-draft-text', className: 'soulheart-guide-textarea', rows: 2, value: draftText, disabled: busy, 'aria-label': L('本地草稿', 'Local draft'), onChange: (e) => setDraftText(e.target.value) }),
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: 'dates-draft-preview', className: 'soulheart-button', disabled: busy, onClick: () => runPreview('prepare-draft', { id: selectedEvent.id, localDraft: draftText }) }, L('预览保存本地草稿', 'Preview local draft'))))
            : selectedEvent ? h('p', { className: 'soulheart-source-footnote' }, L('这条纪念日已隐藏。请先点击“显示隐藏标题”，再编辑标题/备注、调整提醒、改起点、跳过本次或准备草稿；隐藏期间不会读取或改写其草稿。', 'This anniversary is hidden. Reveal hidden titles before editing title/note, adjusting reminders, changing the start, skipping an occurrence or preparing a draft; its draft is neither read nor rewritten while hidden.')) : null),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('待确认的日期候选', 'Date candidates awaiting confirmation')),
            pendingCandidates.length === 0 ? h('p', { className: 'soulheart-source-copy' }, L('没有待确认的日期候选。', 'No date candidates pending.')) : null,
            ...pendingCandidates.map((candidate) => h('article', { className: 'soulheart-source-card', key: candidate.id },
              h('p', { className: 'soulheart-source-copy' }, `${safeCandidateTitle(candidate)} · ${subjectLabels[candidate.subject] || candidate.subject || '—'} · ${candidate.startDate || '—'} · ${candidate.startTimeZone || '—'}`),
              h('p', { className: 'soulheart-source-footnote' }, `${L('类型', 'Type')}: ${kindLabels[candidate.rule?.kind] || candidate.rule?.kind || '—'} · ${L('提醒', 'Reminder')}: ${reminderLabels[candidate.reminder?.mode] || candidate.reminder?.mode || '—'}${candidate.hidden ? ` · ${L('已隐藏', 'hidden')}` : ''}${candidate.silent ? ` · ${L('静默', 'silent')}` : ''}`),
              h('div', { className: 'soulheart-actions' },
                h('button', { type: 'button', id: `dates-candidate-accept-${candidate.id}`, className: 'soulheart-button', disabled: busy, onClick: () => decideCandidate(candidate, true) }, L('由我确认接受', 'Accept as owner')),
                h('button', { type: 'button', id: `dates-candidate-reject-${candidate.id}`, className: 'soulheart-button soulheart-button-quiet', disabled: busy, onClick: () => decideCandidate(candidate, false) }, L('拒绝候选', 'Reject candidate'))))),
            h('p', { className: 'soulheart-source-footnote' }, L('候选先预览、由你确认；不会自动创建，也不会自动读取未授权来源。', 'Candidates are previewed and confirmed by you; nothing is created automatically and unauthorized sources are not read.'))),
          h('section', { className: 'soulheart-source-card' },
            h('h3', { className: 'soulheart-source-title' }, L('旧 rhythm dates（只读）', 'Legacy rhythm dates (read-only)')),
            h('p', { className: 'soulheart-source-copy' }, L('主体未确认；旧日期仅展示，不会被推断为某个人的纪念日，也不会自动迁移。', 'Subject unconfirmed; legacy dates are shown only, are never inferred to belong to anyone and are never migrated automatically.')),
            Array.isArray(view.legacy?.dates) && view.legacy.dates.length > 0
              ? h('div', null, ...view.legacy.dates.map((entry) => h('p', { key: entry.id || `${entry.name}-${entry.date}`, className: 'soulheart-source-copy' }, `${entry.name || '—'} · ${entry.date || '—'} · ${L('主体未确认', 'subject unconfirmed')}`)))
              : h('p', { className: 'soulheart-source-copy' }, L(`旧日期不可用（${view.legacy?.code || 'unavailable'}）。`, `Legacy dates are unavailable (${view.legacy?.code || 'unavailable'}).`))),
          h(BdeRecentActions, { lang, prefix: 'dates', actions, busy, onUndo: (action) => undoAction(action.actionId), onVerify: (action) => verifyAction(action.actionId) }),
          h(BdeExportImport, {
            lang, prefix: 'dates', call, fields: scopedFields(), busy,
            onPreview: (bundle) => runPreview('import', { bundle }),
            exportBlocked: hiddenUnrevealed,
            exportBlockedNote: L('隐藏条目的标题仍处于脱敏状态。请先点“显示隐藏标题”，再进行本机导出；导出会包含隐藏条目的完整内容。', 'Hidden titles are still redacted. Reveal hidden titles before exporting locally; the export includes the complete hidden entries.'),
          }),
          h(BdePreviewPanel, { lang, preview: previewForDisplay, busy, onConfirm: confirmPreview, onCancel: cancelPreview, confirmId: 'dates-preview-confirm', cancelId: 'dates-preview-cancel' })
        ) : null);
    }

    function Dashboard({ t, lang, data, loading, error, onRefresh, call, onSnapshot }) {
      const [tab, setTab] = React.useState(null);
      const activeTab = tab ?? (data?.state?.status === 'ok' ? 'overview' : 'start');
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
      return h('div', { className: 'soulheart-panel', 'aria-label': t('panel.aria') },
        h('style', null, STYLE),
        h('div', { className: 'soulheart-wrap' },
          h('header', { className: 'soulheart-header' },
            h('div', { className: 'soulheart-mark' }, h(Mark, { size: 27 })),
            h('div', { className: 'soulheart-header-main' },
              h('div', { className: 'soulheart-kicker' }, t('header.kicker')),
              h('h1', { className: 'soulheart-title' }, t('header.title')),
              h('p', { className: 'soulheart-lead' }, t('header.lead'))),
      h('span', { className: 'soulheart-badge' }, t(RELEASE_STAGE === 'released' ? 'header.badge' : 'header.badgeCandidate') + ' · ' + VERSION)),
          h('div', { className: 'soulheart-tabs', role: 'tablist', 'aria-label': t('tabs.aria'), onKeyDown: handleTabKeyDown },
            h('button', {
              type: 'button', id: 'soulheart-tab-button-start', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isStart, 'aria-controls': 'soulheart-tab-start',
              onClick: () => setTab('start'),
            }, t('tab.start')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-guide', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isGuide, 'aria-controls': 'soulheart-tab-guide',
              onClick: () => setTab('guide'),
            }, t('tab.guide')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-overview', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isOverview, 'aria-controls': 'soulheart-tab-overview',
              onClick: () => setTab('overview'),
            }, t('tab.overview')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-routine', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isRoutine, 'aria-controls': 'soulheart-tab-routine',
              onClick: () => setTab('routine'),
            }, t('tab.routine')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-mood', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isMood, 'aria-controls': 'soulheart-tab-mood',
              onClick: () => setTab('mood'),
            }, t('tab.mood')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-diary', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isDiary, 'aria-controls': 'soulheart-tab-diary',
              onClick: () => setTab('diary'),
            }, t('tab.diary')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-autonomy', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isAutonomy, 'aria-controls': 'soulheart-tab-autonomy',
              onClick: () => setTab('autonomy'),
            }, t('tab.autonomy')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-life', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isLife, 'aria-controls': 'soulheart-tab-life',
              onClick: () => setTab('life'),
            }, t('tab.life')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-sleep', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isSleep, 'aria-controls': 'soulheart-tab-sleep',
              onClick: () => setTab('sleep'),
            }, t('tab.sleep')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-days', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isDays, 'aria-controls': 'soulheart-tab-days',
              onClick: () => setTab('days'),
            }, t('tab.days')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-dates', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isDates, 'aria-controls': 'soulheart-tab-dates',
              onClick: () => setTab('dates'),
            }, t('tab.dates')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-continuity', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isContinuity, 'aria-controls': 'soulheart-tab-continuity',
              onClick: () => setTab('continuity'),
            }, t('tab.continuity')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-g', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isG, 'aria-controls': 'soulheart-tab-g',
              onClick: () => setTab('g'),
            }, t('tab.g')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-h', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isH, 'aria-controls': 'soulheart-tab-h',
              onClick: () => setTab('h'),
            }, t('tab.h')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-j', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isJ, 'aria-controls': 'soulheart-tab-j',
              onClick: () => setTab('j'),
            }, t('tab.j')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-persona', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isPersona, 'aria-controls': 'soulheart-tab-persona',
              onClick: () => setTab('persona'),
            }, t('tab.persona')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-source', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isSource, 'aria-controls': 'soulheart-tab-source',
              onClick: () => setTab('source'),
            }, t('tab.source')),
            h('button', {
              type: 'button', id: 'soulheart-tab-button-modules', role: 'tab', className: 'soulheart-tab',
              'aria-selected': isModules, 'aria-controls': 'soulheart-tab-modules',
              onClick: () => setTab('modules'),
            }, t('tab.modules'))),
          isGuide
            ? h(GuidePanel, { t, lang, data, call, onGo: setTab })
            : isStart
            ? h(StartPanel, { t, lang, data, loading, error, onRefresh, call, onSnapshot, onGo: setTab })
            : isOverview
              ? h(Overview, { t, lang, data, loading, error, onRefresh, call })
              : isRoutine
                ? h(RoutinePanel, { t, data, loading, error, call, onSnapshot })
                : isMood
                  ? h(MoodPanel, { t, lang, call, legacyMood: data?.state?.data?.mood ?? null })
                  : isDiary
                    ? h(DiaryPanel, { t, lang, call, data, onRefresh })
                    : isAutonomy
                      ? h(AutonomyPanel, { t, lang, data, call, onRefresh })
                    : isLife
                      ? h(LifePanel, { t, lang, data, call, onRefresh })
                    : isSleep
                      ? h(SleepPanel, { t, lang, data, call, onRefresh })
                    : isDays
                      ? h(DaysPanel, { t, lang, data, call, onRefresh })
                    : isDates
                      ? h(DatesPanel, { t, lang, data, call, onRefresh })
                    : isContinuity
                      ? h(ContinuityPanel, { t, lang, data, call, onRefresh })
                    : isG
                      ? h(GProactivePanel, { t, lang, data, call, onRefresh, onGo: setTab })
                    : isH
                      ? h(HMemoryPanel, { t, lang, data, call, onRefresh })
                    : isJ
                      ? h(JKnowledgePanel, { t, lang, data, call, onRefresh })
                  : isPersona
                    ? h(PersonaPanel, { t, lang, call })
                  : isSource
                    ? h(SourcePanel, { t, lang, data, loading, error, call, onSnapshot })
                    : h(Modules, { t, lang, data })));
    }

    const plugin = {
      name: 'soulheart-prototype-client',
      inject: ['slots', 'locale', 'connection'],
      __consoleRegistry: Object.freeze({ cards: CONSOLE_CARDS, createRegistry: createConsoleCardRegistry, readCard: readConsoleCard, heartbeatView: consoleHeartbeatView, cardAvailability: consoleCardAvailability }),
      __continuityQuickIntent: resolveContinuityQuickIntent,
      __createApplyPreviewGuard: createApplyPreviewGuard,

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
              let timeoutHandle = null;
              try {
                if (!ctx.connection?.rpc?.call) throw new Error('Host connection is unavailable.');
                const timeoutPromise = new Promise((_, reject) => {
                  timeoutHandle = setTimeout(() => {
                    controller.abort();
                    reject(newSoulheartHostError(lang));
                  }, SOULHEART_RPC_TIMEOUT_MS);
                });
                const result = await Promise.race([
                  ctx.connection.rpc.call('/api', 'soulheart', {
                    method: 'snapshot', payload: {},
                  }, controller.signal),
                  timeoutPromise,
                ]);
                if (!result?.ok) throw new Error(result?.error?.message || 'Soulheart state request failed.');
                if (!alive) return;
                setData(result.value);
                setLoading(false);
              } catch (err) {
                if (!alive) return;
                setData(null);
                setError(isSoulheartHostTransportError(err) ? newSoulheartHostError(lang).message : (err instanceof Error ? err.message : String(err)));
                setLoading(false);
              } finally {
                if (timeoutHandle !== null) clearTimeout(timeoutHandle);
              }
            })();
            return () => { alive = false; controller.abort(); };
          }, [reload]);

          const refresh = () => {
            if (!loading) setReload((value) => value + 1);
          };

          const call = React.useCallback(async (method, payload = {}) => {
            const controller = new AbortController();
            let timeoutHandle = null;
            try {
              const timeoutPromise = new Promise((_, reject) => {
                timeoutHandle = setTimeout(() => {
                  controller.abort();
                  reject(newSoulheartHostError(lang));
                }, SOULHEART_RPC_TIMEOUT_MS);
              });
              const result = await Promise.race([
                ctx.connection.rpc.call('/api', 'soulheart', { method, payload }, controller.signal),
                timeoutPromise,
              ]);
              if (!result?.ok) throw new Error(result?.error?.message || 'Soulheart request failed.');
              return result.value;
            } catch (error) {
              if (isSoulheartHostTransportError(error)) throw newSoulheartHostError(lang);
              throw error;
            } finally {
              if (timeoutHandle !== null) clearTimeout(timeoutHandle);
            }
          }, [ctx, lang]);

          const applySnapshot = React.useCallback((snapshot) => {
            if (!snapshot) return;
            setData(snapshot);
            setLoading(false);
            setError(null);
          }, []);

          return h(Dashboard, { t, lang, data, loading, error, onRefresh: refresh, call, onSnapshot: applySnapshot });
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
