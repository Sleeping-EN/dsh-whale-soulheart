# Changelog

本项目的所有重要变更都记录在这里。格式遵循 [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/)，版本号遵循 [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html)。

> 本页保留当前正式版 **4.7.1**、上一正式版 **4.7.0**、更早的正式版 **4.6.0**、**4.5.0** 与 **4.4.1**。**4.3.1 及更早的完整历史全文**见 [历史 CHANGELOG](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/CHANGELOG-archive-4.3.1-and-earlier.md)（仅仓库，需联网）；仓库内副本为 `CHANGELOG-archive-4.3.1-and-earlier.md`。

## [4.7.1] - 2026-12-26

> **已正式发布。** 轻量发布规范修订；功能继承 4.7.0。固定发布流程为 **功能验收 → 正式化文案 → 最终打包 → 差异专项复审 → 发布**：功能验收通过后才正式化文案，最终打包后只做差异专项复审，复审通过并取得发布许可后发布同一提交与同一 tar，不再重建。同步 4.7.1 版本入口与当前正式状态文案；无运行时功能变化，4.7.0 已发布包与 tag 不变。详见 [4.7.1 Release Notes](docs/4.7/4.7.1-release-notes.md)、[4.7.1 用户指南](docs/4.7/4.7.1-user-guide.md) 与 [4.7.1 验证记录](docs/4.7/4.7.1-verification.md)。

### Changed

- 发布规范：在 [docs/publishing.md](docs/publishing.md)、[AGENTS.md](AGENTS.md)、[README 维护规范](docs/maintenance/readme-style.md) 与 [版本规则](docs/versioning.md) 中固定五步发布顺序与每步的输入/输出；修正 4.7.0 发布时直接使用原制品留下的当前入口候选措辞。
- 正式化：当前版本入口、README 中英、用户指南、Release Notes、验证记录、模块状态、Wiki 快照、Locale 描述与 package 白名单更新到 4.7.1；重建 client 的版本与 RELEASE_STAGE。
- 文档状态与运行时行为分离：4.7.1 只修改发布规范、版本入口、状态文案与由它们触发的客户端构建；`src/core`、`src/host`、F/G 状态结构与既有 G 行为未改。

### Verification

- 功能验收继承 4.7.0（提交 7d31d1e；全量 442 项、R1–R5、公开 npm 隔离安装 20/20），本版不重审功能；4.7.1 的 released 模式 `npm run check` 与最终打包/差异专项复审见 [4.7.1 验证记录](docs/4.7/4.7.1-verification.md) 与外部发布回执。

## [4.7.0] - 2026-12-26

> **已正式发布（2026-12-26，提交 7d31d1e，按负责人许可直接使用原制品；当时未做正式化提交，4.7.1 起固定正式化流程）。** 基于正式版 4.6.0；按 4.7.0 开发任务书实现 G 主动沟通第一阶段：用户委托的 F 本地提醒、独立决策接口、静默/上限/去重与停止保护。详见 [4.7.0 Release Notes](docs/4.7/4.7.0-release-notes.md)、[4.7.0 用户指南](docs/4.7/4.7.0-user-guide.md) 与 [4.7.0 验证记录](docs/4.7/4.7.0-verification.md)。

### Added

- **G 主动沟通第一阶段**：默认关闭；只读取 F 已确认定时回顾的元数据，在本插件提醒中心显示最小提醒，不复制正文、不建第二份预约、不重复调度；唯一真实通道仅在打开/刷新后可见，无后台唤醒、外部送达或生产模型。
- **授权与设置**：明确的用户委托、有限自然语言/表单预览与确认、时区/静默/每日每周上限/最短间隔/延后或丢弃、包含旧预约开关、合成候选决策接口（communicate / wait / merge / drop / block / capability-unavailable / quiet）。
- **持久与停止保护**：频次与去重先持久预留，提交前复核授权版本、来源与过期；未知回执待核对不重发；暂停、恢复、单条关闭、立即停止、stop-pending 与 stop-intent；F 预约取消/撤权/删除后提醒失效，其他作用域不受影响。
- **控制台与入口**：可选 G 本地提醒卡与 G 面板，添加/移除卡片不改授权，中英同步；打开 F 日记重新验权。

### Changed

- 版本入口、README 中英、Wiki 当前快照、模块状态与 package 白名单迁移到 4.7.0；G 从研究转为部分实现；4.6 及更早发布记录保持不变。
- 4.6 F 日记/自主、4.5 动态心跳与旧数据路径保留；G 状态位于独立 `g-proactive.json`；没有生产模型或外部通道。
- **首轮专项复审修复**：恢复只允许从 paused 进行、stopped 必须重新预览确认；旧授权版本与已销毁实例的排队操作不落盘。异步读取来源/自主状态后按当前时间复核静默、有效期和当前周期限额（排除本组自身预留），跨界的延后释放预留并可重试一次。静默/限额 `drop` 在作用域+稳定事件 ID 上持久终止，刷新与重启不复活。stop-pending 的 `restartProtected` 三态进入 view 与中英文 UI，停止失败不再一律声称重启受保护。G 面板的受众快照、异步 g.view/操作返回与停止二次确认按当前完整作用域校验，迟到响应不覆盖新受众。
- **R5 专项修复**：成功写入提醒时，以实际提交时刻校正该组 usage 账本的 `atUtcMs`，覆盖跨午夜/跨周与最短间隔的周期计数；预留与未成功提交仍保留原预留时间和并发保护。新增跨日、跨周、最短间隔及重启回归（442 / 442）。

### Verification

- 全量 `npm run check`：442 / 442 tests pass（4.6 的 426 + G 核心/服务 15 + Host G RPC 1）；`tests/g-proactive.test.mjs` 与 `tests/host-registration.test.mjs` 覆盖 G01–G06 的隔离语义与 G RPC。
- 4.7 隔离 UI：G01 升级默认关闭/卡片添加移除不改授权/有限自然语言预览确认；G02 真实 F 定时回顾→1 条无正文本地提醒→刷新/重启仍 1 条无重复；G07 中英 390px、键盘合成预览、4.7→4.6→4.7 往返保留 F 预约且不重放。证据见候选回执与 `docs/4.7/4.7.0-verification.md`。
- 未验证：真实模型自然触发（保持 `model-unavailable`）、生产模型费用/延时、真实外部通道、真实 H、Linux/macOS 桌面流程。本候选未 push/tag/发布 npm 或 GitHub Release。

## [4.6.0] - 2026-12-26

> **已正式发布（2026-12-26）。** 基于正式版 4.5.0；按 4.6.0 任务书的 PA1 与 PA2 范围新增统一自主唤醒、意图边界、本地 F 日记、受众隐私、控制台、定时回顾、备份恢复与 F 日记 Agent 工具。详见 [4.6.0 Release Notes](docs/4.6/4.6.0-release-notes.md)、[4.6.0 用户指南](docs/4.6/4.6.0-user-guide.md) 与 [4.6.0 验证记录](docs/4.6/4.6.0-verification.md)。

### Added

- **统一自主行为**：默认关闭的独立策略，需确认工作区、会话、受众、来源、预算和动作；每周期合并候选、至多一次决策；安静不追加调用；超时/无效响应/未知意图/未授权动作/预算耗尽/休息/故障分别记录。
- **停止、休息与预算**：休息期禁止模型轮询，可提前结束；每日调用/Token/费用/时间硬上限与单次超时；并发 due 只保留一个 in-flight；撤权丢弃迟到结果；重启复用计划且不重置额度。
- **F 日记**：本地手动 CRUD、修订/追加理解、回顾只读、删除派生清理、JSON/Markdown 导出；所有读/搜索/导出按显式受众过滤，多来源取交集，未知来源隔离，撤权后重启仍隐藏。
- **控制台与 UI**：F 日记和自主行为两个 tab、两张可选总览卡；预览/确认/拒绝、暂停/恢复、休息/结束、二次确认停止，中英双语。
- **受众隐私核心**：显式 audience allowlist、交集、未知来源拒绝；模型上下文构建只读取允许受众的可见日记。

### Changed

- 版本文档、README 中英、Wiki 当前快照、模块状态与 package 白名单迁移到 4.6.0；F 模块阶段转为已实现；4.5 及更早发布记录保持不变。
- 保留 4.5 固定/动态心跳、一次性调整、C 双账本、I 人设和总览布局；新状态位于独立文件，4.5 不读取。

### Verification

- 第三轮复审修复：F 撤权与失败保护统一使用 workspace+session 内 parentId/derivedFrom 后代闭包；恢复改用本地+备份联合来源固定点校验，父已撤权/删除/无法验证不恢复后代、独立合法记录保留；4 项反例先红后绿（旧提交 4/4 fail）。
- 第二轮复审修复：新增 12 项反例先红后绿；自主授权/暂停/停止/撤权在落盘失败时事务化与 stop-pending/stop-intent；F 日记写入成功才改内存，撤权按 workspace+session scope 并带失败保护 sidecar；wishes 按当前策略 scope 可读并显示。
- PA2 补充：F 定时回顾（单列授权，只提醒不写、不唤醒模型）、scope 校验并带删除墓碑/撤权保护的备份恢复、按 exec 会话派生 scope 且须 Host 审批的 F 日记 Agent 工具；V02–V04 隔离 Host harness 使用真实 apply/RPC/timer 与模拟模型，真实自然触发仍未验证。
- P0 复审核查：11 个反例先红后绿；F scope、愿望来源、撤权/休息/关停/过期门与预算预留/会计未知均修复；P0 后 V01/V05/V06/V07 再跑通过。

- 4.6 新增 55 项测试（含 Host RPC 端到端）后全量 426 项通过；控制台 UI 双语 390px 与真实候选包 V07 已执行；V01 四阶段隔离往返、V05 离线/Host 超时浏览器验证、候选包内 20 项核心复测与 V08 本地发布 dry-run（未发布）与 V06 浏览器/心跳零读证据已通过；真实模型自然触发、其余 PA2 与独立复审仍未完成。

## [4.5.0] - 2026-12-26

> **2026-12-26 已正式发布。** 本版在 4.4.1 上增加动态 A 内部心跳。说明见 [4.5.0 Release Notes](docs/4.5/4.5.0-release-notes.md) 与 [4.5.0 用户指南](docs/4.5/4.5.0-user-guide.md)；验证与已知缺口见 [4.5.0 验证记录](docs/4.5/4.5.0-verification.md)。正式发布：GitHub [v4.5.0](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.5.0)、npm dsh-whale-soulheart@4.5.0。

### Added

- **动态 A 内部心跳**：Dashboard 手动表单与 Agent 结构化工具共用同一 plan；预览不写盘、不读 C、不启动计时，保存（`a-heartbeat-dynamic.json`，含修订/上一份/最近排定）与独立授权分离。
- **下一次到期**：每次有效触发后只算一次 `基准 + 作息偏移 + 已授权 C Agent 能量偏移 + 明确确认的 I 整数 + 有界随机`，夹到最短/最长；静默窗候选顺延到下次醒来。计划含时区、原因码、breakdown、due 与失败降级说明。
- **唯一任务交接与降级闸**：授权动态前撤销旧固定/动态授权；失败尝试回滚或安全暂停。动态授权期间 ledger version=2，旧 4.4.1 fail-closed；取消后回 version=1。
- **一次性调整（按项目书及 Q166 复审转述的历史摘要）**：Agent/Dashboard 可预览一次性有界偏移；用户可修改数值后重新预览（旧提议失效）、拒绝、确认“只接受一次”，或关闭已接受未用的调整。下一次新排程才加一次并受最短/最长夹取，用后或到期失效，不改 plan/长期偏好；重新授权或取消会作废 pending。提案仅接受数值字段，额外自由文本（含施压文案）被拒；工具描述禁止情绪施压、消费/授权绑定。Q166 完整原文仍未确认，不声称覆盖未写明的条款。
- **撤销保存**恢复上一份方案但不复活许可、不启动计时；新增 8 个 RPC 与 8 个 Agent 工具（含一次性调整 close），保存/授权/撤销/接受/关闭等都需显式确认，Agent 操作需逐次 Host 批准。
- **C 双账本隔离（复审 P0 修复）**：新增 `cMoodService.agentStateView(workspace)`，心跳规则只在计算周期时读取 `c-agent-state.json`，经 `fs.readFile` 监测验证 `c-user-mood.json` 零读取；Dashboard/console 的完整 `view()` 仍是唯一双账本读取路径。V04/V05 同时补了真实 UI 卡隐藏/恢复与真实 cMood 用户自述对照证据。

### Changed

- A 的固定心跳默认、旧锚点算法、暂停/恢复/取消、配置修订/会话绑定与失效保持不变；C 双主体账本、I 人设、卡片布局与 D/E 语义不变。升级不自动启用动态；新增不增加总览卡。
- 当前文档入口、README 中英、Wiki 源快照、模块状态与版本号到 4.5.0 正式版；4.4.1 及更早文档保留。
- UI 顶部系列标签中英文由“4.4 系列 / 4.4 series”修正为“4.5 系列 / 4.5 series”。

### Fixed

- **本地 Host 不可达/超时**：客户端 RPC 加 5 秒超时护栏（失联 fetch 立即失败、挂起请求 5 秒后结束），把 `Failed to fetch`/超时归一为本地化的 Host 不可达错误并明确“未确认成功”；按钮恢复，保留“刷新读回”重试。仅阻断外网而本地 Host 正常时，手动配置、预览、保存、撤销仍可用。
- **真实 C 坏用户账本误报**：Mood 不再把 invalid-json/invalid-ledger 用户账本显示为 0 条/空记录；显示具体读取错误并隐藏用户写入控件，Overview 摘要显示“用户账本不可用 · Agent已启用”。Agent 账本、Persona 等其它卡继续；新增 console-ui 坏用户摘要自动测试（371 tests）。

### Verification

- 动态策略/服务/RPC/工具/UI 与 4.4.1 全量回归、构建、最终实包、隔离升级回退、C 来源撤回、静默窗、重启不重抽与包检查见 [4.5.0 验证记录](docs/4.5/4.5.0-verification.md)。本版未重采样 T09 模型回复或上下文压缩。

### Known gaps

- **Q166 完整原文仍未确认**：复审提供了历史摘要（鱼可提议，用户可同意、修改、拒绝或关闭；禁止情绪施压诱导消费、授权或改变决定）；本地已按此补最小边界（重预览即修改、已接受未用可关闭、数值-only 提案与禁止施压说明），但不能对照完整原文的其他条款。自然语言对话中的施压无法仅靠本地校验完全阻止，结构化工具路径已强制。没有内置自由语句解析器：Agent 生成结构化字段，本地预览/确认与手动表单始终可用。

## [4.4.1] - 2026-12-26

> **2026-12-26 正式发布。** GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.4.1>；npm：`dsh-whale-soulheart@4.4.1`（latest）。本版只整理文档、导航与发布包，不增加功能，不改运行逻辑、授权、用户数据格式或模块状态语义。完整说明见 [4.4.1 Release Notes](docs/4.4/4.4.1-release-notes.md)，完整验证见 [4.4.1 验证记录](docs/4.4/4.4.1-verification.md)。

### Changed

- 重写中英文首页与文档导航：主导航只保留 **快速开始、使用指南、数据与安全、开发者中心、历史档案** 五个入口，新读者顺序前移，重复版本入口合并。
- 4.3.1 及更早的完整 CHANGELOG 与旧导航归档；旧指南、阶段计划、独立审查、历史截图与证据继续留在仓库但不随 npm 包分发。
- [ROADMAP](ROADMAP.md) 已将当前稳定版更新为 4.4.1，并保留 4.4.0 的发布记录链接。
- `package.json` 的 `files` 收紧为明确白名单，保持运行文件、协议、必要示例、当前指南、许可证与详情横幅；新增随包链接/锚点/图片检查与反例。

### Verification

- 本地检查、最终补验（I 挂接/卸载/重启/重装）、包体积对比与隔离验收见 [4.4.1 验证记录](docs/4.4/4.4.1-verification.md)；候选远端 CI run 51813307992 的 Windows 与 Linux 均 success。正式发布后的 npm、tag、GitHub Release 与 Wiki 状态见包外正式发布回执。

## [4.4.0] - 2026-12-25

> **2026-12-25 正式发布。** GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.4.0>；npm：`dsh-whale-soulheart@4.4.0`（latest）。本版交付控制台卡片一期与 I 人设管理，不接真实 H/F/G，不改变 A 心跳授权边界。范围见 [4.4.0 Release Notes](docs/4.4/4.4.0-release-notes.md) 与 [4.4.0 用户指南](docs/4.4/4.4.0-user-guide.md)。

### Added

- **控制台卡片一期**：总览初始为空，仅“管理卡片”；目录展示可添加卡片的双语标题/简述/状态；可添加、移除、上移/下移并重启恢复。布局按配置/工作区/鱼身份隔离写入 `console-layouts.json`，区分未初始化与主动清空；旧版固定总览仅由用户主动恢复。支持 A、C、I 摘要及原总览信息卡片，失效 ID 安全跳过，单卡渲染错误隔离。
- **I 人设与表达**：独立于 A/H 的 `persona-state.json`；来源名称/段落键/作用域/优先级、锁定、长期偏好、版本历史；预览→确认→回读、外部变化停止覆盖、回滚、脱敏导出与导入预览。Host `systemPrompt.section` 单一挂接，assemble 验证；区分已保存/已挂接/已验证。许愿分类覆盖临时/长期/玩笑/歧义；Agent 只可建议，写入需 Host allowed-once。
- **A–I 模块清单**：I=implemented，无硬依赖；修正 schema/validator 的 ID 与依赖校验，拒绝重复与悬空引用；模块状态文本校验改由 manifest 驱动并显式断言 A–I。

### Changed

- `src/client/index.js` 总览改为注册表驱动，`HeartbeatDetails` 与旧边界说明也受卡片选择控制；模块状态页继续列出全部 A–I。新增 Persona 页与 tab。
- 兼容与边界：I 不修改 A 作息/C 账本/旧 mood，不读无关文件；A 心跳授权、默认关闭、会话绑定不变；C 双主体继续分账；F/G/H 无新增功能。
- 版本源、README、docs 导航、ROADMAP/versioning、模块状态与 Wiki 源稿同步到 4.4.0 正式发布状态；历史 4.3.1 文档保留原貌。

### Fixed

- 总览不再用一套共享 builder 构建全部模型；14 张内置卡按需读取并绑定自己的 read。心跳 `tasks` 容器与每个元素先验证，`[null, 有效项]` 保留有效项并提示忽略坏项；非数组、`[null]` 或全部无效时只让心跳相关卡局部失败。读取、渲染、可用性判断逐卡隔离，错误卡可“重试”，其他卡、目录和移除操作继续可用。
- 心跳状态优先级：`unverified`/未知状态即使夹带 active 任务，也只显示“未确认”，不再显示已启用或已送达；`error`/`unavailable` 保留错误或不可用；`ok + []` 为无任务，`unverified + []` 为未确认。未改 Host 协议、任务、授权与 I 提示链。
- PA3 故障隔离回归与 PA4 P2 断言纳入 `tests/console-ui.test.mjs`；文档同步 PA1 历史、PA2–PA4 补验、操作边界和 PA2 T09 计数勘误：0→1→1→1，历史 marker 不计作重复注入。

### Verification

- 自动化与隔离 DSH 验收见 4.4.0 验证记录（保留 PA1 原表，追加 PA2–PA4 补验与勘误）。正式发布前后的最终安装、T01–T11 实测、哈希与 CI 状态见包外正式发布报告，包内不自引用。
