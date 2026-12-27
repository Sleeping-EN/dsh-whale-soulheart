# Soulheart A–J 模块状态

此表描述 **4.9.1 当前正式版**（2026-12-27；文档一致性补丁，J 知识、按需核实与自主学习第一阶段与 4.9.0 相同且为部分实现，无运行时变更）。它同步自 `protocol/modules.json` 的 `capabilityStage`；不把协议字段、UI 卡片或研究原型算作实现。

<!-- soulheart:module-status:v1
A=implemented
B=partial
C=implemented
D=partial
E=partial
F=implemented
G=partial
H=partial
I=implemented
J=partial
-->

## 统一能力阶段定义

| 阶段 | 含义 |
| --- | --- |
| **规划** | 已确定方向或边界，尚未实现运行能力。 |
| **研究** | 有研究问题、原型或设计预研；不随包提供可用功能。 |
| **部分实现** | 已有部分可用能力或共享状态字段，但模块职责尚未完整实现。 |
| **已实现** | 已按当前定义交付可验证的实现与用户入口；不等于长期愿景全部完成，也不等于已公开或已授权。 |

“实现阶段”只看实现；**启用、授权、运行** 是另外三个独立事实。Dashboard 从 Host 当前快照读取它们，读不到显示“未知”，不推断为未启用，也不会因此启用或授权模块。

## 模块状态（4.9.1）

| 模块 | 实现阶段 | 当前范围与边界 |
| --- | --- | --- |
| **A. 作息与心跳** | **已实现** | A1 作息计算/只读预览；A2 独立 `a-routine.json` 的预览/确认保存/撤销；可选固定内部心跳默认关闭、单独确认并绑定宿主会话；4.5 增加动态方案预览/保存与独立授权、按作息/已授权 C Agent 能量/有界随机计算下一次到期、原因解释、撤销与重启对账。动态授权期间 ledger version=2，旧 4.4.1 fail-closed。不调用 DSH 原生 schedule，不发消息、不唤醒 Agent、不调模型。 |
| **B. 梦与睡眠** | **部分实现** | 共享状态字段 `dream` / `sleep_quality` 可记录和显示；没有睡眠监测、自动做梦或后台生成。 |
| **C. 心情** | **已实现** | 4.3 系列：用户自述与 Agent 自身模拟状态各用独立账本 `c-user-mood.json` / `c-agent-state.json`；用户记录可新增、纠正、撤销、删除、对比/恢复；Agent 状态由自己的事件、基线与时间确定性派生，默认关闭、可解释/重置/客制化。旧 `rhythm.json.mood` 只读标“主体未确认”。无深度联动，无自动情绪推断，不接 H/G/F。 |
| **D. 小日子与日常计划** | **部分实现** | `today_plan` / `next_question` / `pending` 为共享状态字段；既有受控计划/撤销能力可用；没有自动计划或提醒。 |
| **E. 纪念日** | **部分实现** | `dates` 字段经共享 Schema 校验和展示；没有自动提醒或调度。 |
| **F. 日记** | **已实现** | 本地 `f-diary.json`：预览确认新增/修订/追加理解/回顾/删除/导出，手动路径不依赖模型或外网；按显式受众过滤、未知来源隔离、多来源取交集、撤权立即隔离派生内容。不自动写入 H，不复制全文到 C；旧的 `diary_last` 不再是当前运行时。 |
| **G. 主动沟通** | **部分实现** | 4.7 第一阶段：默认关闭；用户委托只读 F 已确认 `timedReviews` 的稳定 ID、到期时间与作用域元数据，不复制正文、不建第二份预约、不重复调度。唯一真实通道为插件内提醒中心，仅打开/刷新可见；无外部送达、后台唤醒或生产模型。另有合成候选决策接口、静默/上限/最短间隔、持久去重/预留、暂停/停止与 stop-pending/stop-intent、来源撤权/取消后的失效；A/C/I/H 不是必需依赖。 |
| **H. 记忆与长期理解** | **部分实现** | 4.8.0 H 第一阶段：原生 H SQLite 本地库，手动候选/确认/纠正/历史/搜索/归档/锁定/删除预览/导出/隔离恢复；按工作区/主体/受众/purpose 授权，默认不自动注入；受控加强、独立墓碑 guard、dsh-memory-engine JSON 副本导入/批次撤销及并发绑定；无实时同步、无自动删除既有记忆；完整知识库未接入；H-0/H-1 仍为包外研究原型。 |
| **I. 人设与表达** | **已实现** | 独立于 A/H 的本地人设来源、已确认长期偏好、锁定段落与版本历史；经预览/确认后才写入，支持回滚、脱敏导出与导入预览。真实运行提示经 Host `systemPrompt.section` 挂接并验证 assemble；不写系统提示为权限，不删除真实经历，不扫描无关文档。 |

| **J. 知识、按需核实与自主学习** | **部分实现** | 4.9.0 J 第一阶段：独立 `j-knowledge.sqlite` 本地知识库；受控 Markdown/JSONL/目录 manifest 导入、来源版本与有效期、检索/原文/证据核实、私有/公共/授权共享域与撤权；学习方向预览确认、A 心跳仅提供机会、手动学习、带出处的学习笔记、阶段独立、纠正/撤回；默认不自动注入、不联网、不调用付费模型；完整社区生态/在线提供者与生产模型未接入。 |
## 状态读取与边界

- **实现状态**：来自 `protocol/modules.json` 的 `capabilityStage`（规划/研究/部分实现/已实现）。
- **启用状态**：当前没有统一模块级启用开关。Dashboard 对该类显示“未提供模块级开关/未知”，不推断为未启用。C 的“Agent 自身动态”开关单独读取 C 账本（默认关闭）；用户自述始终按需可用。
- **授权状态**：A 的授权状态来自 Host 的真实心跳数据（active / paused / revoked / none / unknown）；C 无长期授权，每次操作单独确认；其余模块不适用。没有新的授权或权限模型被扩大。
- **运行状态**：A 从 Host `heartbeatRuntime.phase` 映射（running / paused / off / attention / unknown）；C 从 C 当前账本视图映射（本地账本可读 / unknown）；其余显示不适用。读取失败是 unknown，不显示“未启用”。
- **C 账本异常**：Agent 心情账本若为 `invalid-json`、`unreadable`、`incompatible-version`、`invalid-ledger` 或 `workspace-mismatch`，C 的启用状态显示“未知（无法读取）”、运行状态显示“需要处理”；C 页面明确提示账本无法读取并隐藏派生/启用/设置控件，不回退为“未启用”或基线 50。用户账本仍独立可读。
- 本页/总览/Dashboard 只读；不自动启用、不授予权限。
- 每次模块交付须同步 `protocol/modules.json`（Dashboard 来源）、README.md、README.en.md、Wiki 的 `Scope-and-Status` 页面与本文件。`scripts/check-module-status.mjs` 检查这几个来源的 marker 与 manifest 一致；当前 Wiki 源快照见 [wiki-scope-and-status.md](4.8/wiki-scope-and-status.md)。

相关：[4.4.1 用户指南](4.4/4.4.1-user-guide.md) · [4.4.1 Release Notes](4.4/4.4.1-release-notes.md) · [4.4.0 用户指南](4.4/4.4.0-user-guide.md)（稳定版；4.4.1 不改变模块阶段）
