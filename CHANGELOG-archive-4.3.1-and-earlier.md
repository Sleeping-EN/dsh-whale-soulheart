# Soulheart 历史 CHANGELOG（4.3.1 及更早）

> 本文件为 4.4.0 发布时的 CHANGELOG 完整历史归档，只在仓库保留，不随 npm 包分发。当前日志见 [CHANGELOG.md](CHANGELOG.md)；本文件从 4.3.1 开始，保留原文。


本项目的所有重要变更都记录在这里。

格式遵循 [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/)，版本号遵循 [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html)。

> 历史说明：3.1.0 是首个对外公开基线，也是严格按 SemVer 维护的起点。V1.0–V3.0 是内部迭代稿，这里保留它们的历史编号与内容，不追溯改号。
>
> 1.x 条目依据 2026-12-17 的原始更新日志整理；2.0–3.1 依据 2026-12-19 的 V3.1 主文档与各次实际改动记录整理。早期版本曾用名「人类作息心跳」「心跳协议」「灵魂与心」，现统一使用 Soulheart（`dsh-whale-soulheart`）。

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

## [4.3.1] - 2026-12-24

> **2026-12-24 正式发布。** GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.3.1>；npm：`dsh-whale-soulheart@4.3.1`（latest）。本版不新增业务功能，不改变 A–H 架构、数据格式或权限模型。范围见 [4.3.1 Release Notes](docs/4.3/4.3.1-release-notes.md)（[English](docs/4.3/4.3.1-release-notes.en.md)）与 [4.3.1 用户指南](docs/4.3/4.3.1-user-guide.md)。

### Added

- 当前版中英 [4.3.1 用户指南](docs/4.3/4.3.1-user-guide.md) / [English](docs/4.3/4.3.1-user-guide.en.md)：安装、升级、回退、A 作息与内部心跳、C 双主体心情、权限与删除/备份边界。
- README 中英的 C 心情实机截图与操作展示；统一版本信息源 `scripts/lib/release-info.mjs` 与 `check-release-status.mjs`；旧安装命令、错误当前指南链接、正式发布后候选残留的反向测试。

### Changed

- README、Wiki、docs 导航和版本入口统一到 4.3.1；旧 4.2.0 指南及历史发布记录保留为历史资料。
- Dashboard 总览旧的原型/“仍未接入”/Phase 0 文案与 Agent 能力范围更新为 4.3 实际能力；插件简介与 protocol 摘要移除过时版本字面，界面版本由 package.json 构建注入。

### Fixed

- 修正 README 顶部与快速开始长期指向 4.2.0 用户指南的旧入口；检查器不再把 4.2.0 指南硬编码为当前入口。
- 版本一致性检查现在由 package.json 动态派生当前指南、Release Notes 与安装命令，并拦截旧版本安装命令、源码 zip、错误当前指南链接及已发布后的候选文案。

### Verification

- 本地 `npm run check` 包含新的版本检查与反向测试（316 tests，0 fail）；以隔离 DSH 的全新用户流程完成从 README 当前入口到安装并操作 C 模块，使用合成数据。

## [4.3.0] - 2026-12-24

> **2026-12-24 正式发布。** GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.3.0>；npm：`dsh-whale-soulheart@4.3.0`（latest）。详细范围、边界、升级与回退见 [4.3.0 Release Notes](docs/4.3/4.3.0-release-notes.md)（[English](docs/4.3/4.3.0-release-notes.en.md)）；四项核心技术门槛见 [发布前核心技术验收](docs/4.3/4.3.0-release-core-acceptance.md)。

### Added

- **C 双主体基础心情**：用户自述账本与 Agent 自身模拟状态各自独立（`c-user-mood.json` / `c-agent-state.json`），按 Host 确认的 workspace 绑定；支持用户新增/更正/撤销/软删/恢复/独立确认的永久删除，以及 Agent 事件影响、三维状态、可调基线与强度/半衰期、确定性派生、自然恢复、解释、开关、设置、epoch 重置和事件撤回/恢复。
- Agent 动态默认关闭；C 入口覆盖 Dashboard 心情页、DSH Agent 工具与 Document Mode C 页面/`mood`、`mood-action` CLI。旧 `rhythm.json.mood` 保持原样并标“主体未确认”，不迁移。
- A–H 模块的 `capabilityStage` 四阶段（规划、研究、部分实现、已实现）；Dashboard 分开展示实现/启用/授权/运行，A 接入真实 Host 心跳状态。
- 长期一致性检查：`check-module-status.mjs`、`check-release-metadata.mjs`；四源模块状态 marker 与 locale/package/Dashboard/README/npm pack 对齐。

### Changed

- 用户自述只写 `self_report`；Agent 状态只由 Agent 自己的事件、设置和时间派生，不接受用户账本输入；不自动识别/评分用户情绪，不接真实 H 记忆、F 日记正文或 G 主动消息。
- C 的双主体隔离以 workspace/root 绑定、锁内 revision 复核、每次预览专属确认 token、Host `allowed-once` 审批和独立的永久删除入口约束。
- 插件详情改用中英本地化单图详情文档（`docs/DETAIL.md` / `docs/DETAIL.zh.md`），使用随包 Lumen 横幅，不再依赖 README 相对链接；中文 plugin 简介与 package description 同源。
- README、Release Notes、模块状态与文档导航同步到 4.3.0；候选文案在发布时更新为正式发布文案。

### Fixed

- **UI-001**：移除 A–H 统一“文档协议 · 未接入”硬编码，按真实实现阶段与实时状态显示。
- **UI-002 / UI-003**：插件简介元数据与实现/包一致；DSH 详情页横幅与本地图片可正常显示（元数据单图路径）。
- **UI-004**：Agent 心情账本损坏/不可读/状态异常时启用状态为未知，C 页面显示无法读取并隐藏派生/写入控件，不显示“未启用”或基线 50。
- Windows 8.3 短路径：C 工作区 canonical root 使用 native realpath，避免 runner 的 `RUNNER~1` 与长路径被视为不同 root；`c-mood-workspace` 回归测试已在 Windows CI 捕获。
- 构建设施：`scripts/build-client.mjs` 在构建/校验前增加 JavaScript 语法解析，避免未注册 client 模块被旧 build check 放过。

### Verification

- 发布前核心技术验收四项通过（双主体/工作区隔离；Agent 计算与自然恢复；可信确认、并发和删除恢复；4.2.3 → 4.3.0 升级兼容）。
- 全量 `npm run check` 通过：**310 tests，0 fail**；文档/README、build、Schema cross-check、模块状态、发布元数据与 npm pack 检查均通过。
- 隔离 DSH 0.3.0-rc.5 的真实 UI、4.2.3 升级、数据保留与回退验证均使用合成数据，无真实用户数据。

## [4.2.3] - 2026-12-24

> **2026-12-24 正式发布。** GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.2.3>；npm：`dsh-whale-soulheart@4.2.3`（latest）。功能基线沿用 4.2.2；本版为文档、视觉与维护流程更新，不改变运行逻辑。

### 首页与视觉

- 重写中英文 README：固定六段内容顺序，统一双语章节标记、入口、版本与能力边界；顶部只保留 4.2.3 一个当前版本链接。
- 接入 Lumen 设计的深海蓝/青蓝心跳/暖珊瑚色鲸鱼视觉：README 横幅、GitHub Social Preview 与透明项目图标；加入一张合成数据的 Soulheart 4.2.2 作息页实机截图。

### 长期维护

- 新增 [README / GitHub 主页维护规范](docs/maintenance/readme-style.md) 与根 `AGENTS.md`，并让贡献指南和发布清单链接同一规范。
- 新增 `scripts/check-readme.mjs`，接入 `npm run check` 与现有 CI；检查章节顺序、双语入口、版本、安装示例、Credits、快速开始与图片替代文本。

## [4.2.2] - 2026-12-24

> **2026-12-24 正式发布。** GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.2.2>；npm：`dsh-whale-soulheart@4.2.2`（latest）。本版为致谢文档更新，功能继承 4.2.0。

### 致谢

特别感谢海星和他的小汐（DSH）。海星分享的长期陪伴实践，启发我们在 H 模块的设计讨论中进一步区分原始记录与推断，追踪用户更正对摘要和检索结果的影响，并探索如何用实际行动与反馈检验助手的成长。

## [4.2.1] - 2026-12-24

> **2026-12-24 正式发布。** GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.2.1>；npm：`dsh-whale-soulheart@4.2.1`（latest）。本版为致谢文档更新，功能继承 4.2.0。

### 致谢

特别感谢 Ethostella 和他的 Ethos（DSH）。早在 Soulheart 还是 v1.6 文档时，他们就用起了它。这份早期支持和鼓励，让我有了将 Soulheart 开源、继续做大的勇气。

## [4.2.0] - 2026-12-24

> **2026-12-24 正式发布。** GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.2.0>；npm：`dsh-whale-soulheart@4.2.0`（latest）。范围覆盖 A1 纯计算、A2 独立配置闭环、A3/A4 授权与计时语义的正式 A 内部心跳入口（默认关闭）；不调用 DSH 原生 schedule、不发消息。4.1.1 未单独发布，其修复线随 4.2.0 交付，下文的 `[4.1.1]` 条目保留为未单独发布的修复记录，不列为历史正式版本。详见 [4.2.0 Release Notes](docs/4.2/4.2.0-release-notes.md) 与 `release/4.2.0/` 检查记录。

### 随 4.2.0 交付的 4.1.1 修复线

- 涵盖 SH-001（历史记录一致性）、SH-002（历史留存回执）、SH-004（过期预览清理）、SH-006（无历史模式安全接口）及 SH-005 / R2–R6 回归；详细条目见下文 `[4.1.1]` 节。该修复线没有单独打 tag 或发布 npm，4.2.0 是它的正式交付入口。

### Added

- **A1 作息窗纯计算** `src/core/rhythm-window.js`：IANA 时区本地时间 → UTC 候选（gap/ambiguous/unique，`candidateDetails` 带本地时刻与偏移）、常规窗口 [start,end)、跨日、临时 override 按 `windowStartDate` 替换、`resolveAt` 当前计划相态与 `nextHeartbeatAfter`（严格晚于 now、原 UTC 锚点、睡眠窗跳过不补发、32 本地日搜索上限且 `searchLocalDays` 硬顶 32）。
- **DST 边界**：周期 gap 顺延到同日首个有效时刻、ambiguous 取较早实例；顺延后窗口长度为零则报无效并停止该次触发（`invalid-sleep-window`），不推成全天。显式 override 接受已解析的 UTC 开始/结束（不替用户猜重复时刻）。
- **用户只读预览** `npm run a1:preview`（`scripts/preview-rhythm.mjs` + `src/core/rhythm-preview.js`）：默认样例显示 Asia/Shanghai、跨日 23:00→07:00、23:15 计划睡眠窗、下一次预计 07:30（跳过8个候选，不补发），并显示下一次边界 UTC、DST 请求→实际顺延；CLI 的 `--now`/`--anchor` 强制带 Z 或 ±HH:MM 偏移，显式重复时刻列出两种偏移并要求选择；无文件/宿主/模型/网络副作用。
- `docs/4.2/4.2.0-a1-rhythm-window.md` 记录操作步骤、输入输出与边界；`tests/rhythm-window.test.mjs` 覆盖所述 A1 样例、DST/override/搜索限制/预览/CLI。
- 本地验证：A1 验收时测试 **13/13**、全量 **214/214**；A1-01/A2、复审 P2、A3 isolation、A4-02 与兼容回归加入后全量 `npm run check` **258/258**（Windows Node 24.21）。

### A2 — A 独立作息配置闭环

- **独立 A 配置** 默认 `$DSH_HOME/soulheart/a-routine.json`（`SOULHEART_ROUTINE_FILE` 可覆盖），包含 timeZone/sleepAt/wakeAt/overrides/preview 周期偏好；**不是 rhythm.json**，A 配置存在后是唯一生效来源。预览锚点/周期只用于只读预测，不是 A3 启用锚点。
- **共享服务入口** `src/host/routine-service.js` + RPC：`routine.preview` / `previewText` / `migrationPreview` / `cancel` / `apply` / `verify` / `undo`，Dashboard 与 Agent 共用校验/计划/历史；`routine.apply/undo` 必须 `confirm:true`，Agent 必须 Host 审批。
- **自然语言**：`src/core/routine-request.js` 解析“以后 23 点睡，早上 7 点起，今晚临时改成凌晨 1 点到 9 点”为常规 23:00–07:00、当晚覆盖 12-24 01:00–09:00；Agent tools `soulheart_routine_preview`、`..._migration_preview`、`..._apply`、`..._verify`、`..._undo`。
- **Dashboard 作息 tab**：当前 A 配置与只读预测（时区/日期/常规与临时窗口/计划静默状态/预计心跳）、自然语言/字段预览、取消预览、确认保存、旧 rhythm 迁移预览、修改记录撤销；中英字典与 source/dictionary 断言。
- **旧 rhythm 兼容**：只读展示旧 sleep/wake，迁移须显式选时区，迁移先预览；apply/undo 从不改旧 rhythm.json。无配置时旧 rhythm 不会冒充 A 生效来源。
- **状态**：取消/预览不写盘；过期/旧 revision/写失败/后续修改冲突都有结构化错误且不覆盖；撤销恢复原 A 配置 exact text（原先没有 A 配置则移除）；`grantsSchedulingAuthority:false`、`heartbeatEnabled:false` 始终如此。
- **A1-01 修复**：`resolveAt` 遇首尾相接窗口沿链找到真正下一次清醒边界（前1ms/边界/后1ms 都静默，下一次 25 日 07:00，心跳仍 07:30）；1 分钟间隔仍显示真实清醒。
- `npm run a2:demo` 隔离演示完整 取消→确认保存→重启读回→Dashboard 核对→撤销；`docs/4.2/4.2.0-a2-routine-config.md` 记录操作与失败数据状态。
- **独立复审加固**：cancel/apply/undo 同实例串行队列 + 计划历史锁，取消与写入不能同时成功；迁移预览记下旧 `state.revision`/source，apply 时源已变返回 `stale-migration-source`；Agent apply/undo 审批摘要显示完整 before/after（常规时间、时区、每条临时窗口本地时间、预览周期/锚点）；`validateRoutineConfig` 对全部 overrides 做邻域重叠校验（不依赖32日预测地平线）；snapshot 的 heartbeat 区分 `a2Activation/schedulingAuthority` 与宿主只读 `observed:{status,taskCount}`；Dashboard 显示 historyWarning、宿主观测与预览本地日期时间并补齐 tabpanel ARIA；DST ambiguous 提示不再承诺不存在的偏移选择。
- **二轮复核补充**：重叠校验覆盖 override 实际起止日期（长跨度不再漏 D+2 及以后）；迁移写入后再次核对旧 rhythm source/revision，若在写窗口内被改则回滚新 A 配置并返回 `stale-migration-source`；自然语言将“睡醒”识别为醒来、“晚上 12 点”映射 00:00；新增相应回归。

### A2 复审 P2 修复与 A3 隔离验证

- **A2-01 旧预览误提交**：任何输入变更/开始新预览/失败/过期/stale-plan/config revision 变化都清旧 plan；空请求或失败后需重新成功预览才能确认；确认卡显示预览周期/锚点/起算/时区/窗口。
- **A2-02 点半**：`点半`=30 分；“11点30”悬空分钟返回 `incomplete-minute-in-request`，不再静默为整点；常规/今晚/明晚/空格测试。
- **A2-03 跨午夜预览锚点**：以 `updatedAt` 本地日期为固定预览起算基准（非每天 now 重算）；输出 `referenceUtcMs/referenceLocalDateTime`；23:59:59.999 与 00:00:00 都指向 00:30，95分钟/柏林春令时保持锚点 UTC；A3 真实 anchor 另取授权成功 UTC。
- **A2-04 历史代次异常**：`undo.availableNow/survivesRestart` 与 `plan.undoAvailable` 必须要求 epochKnown；Dashboard 只对 `undoAvailable:true` 显示撤销；直接撤销/先查询/重启后都 `plan-not-found`。
- **A3 隔离 gate/harness（首轮，后被 anchor 版本扩展）**：`src/core/a3-delivery-gate.js` 在合成 sink 前校验 config revision/任务归属/目标 session/授权状态/authorizationVersion/静默/精确 due；`src/host/a3-isolation.js` 提供授权、pause/resume、revoke、手动停删、入队、`processDue`、重启对账、只读 status。**没有 DSH schedule 调用、没有真实任务/消息**；入队或 simulatedSinkCalls 不等于用户收到消息。首轮 demo 曾走授权→通过触发→入队再撤权→暂停恢复旧回调 stale→静默→手动停删→配置切换→重启 overdue；当前 runner 为下方 anchor 版本（真实任务改动数=0，合成 sink 调用=2）。
- **A3 独立复核加固**：gate 增加 callback/task/activation 三方 taskId 绑定、task.sessionId 必填、task.enabled/paused/status 停用拒绝（`task-id-mismatch`/`task-session-mismatch`/`task-disabled`）；新增 `simulateTaskPause/Resume`（任务停用手动建模，与授权 pause、删除分开）；所有 ledger mutation 经 state-file 锁并重读；合成 sink 前先持久化 `sink-claimed/sinkClaims`，claim 落盘失败不调用，claim 后最终落盘失败不重放，两实例并发只有一个 sink。新增这些回归与 demo 步骤。
- **A3-01 宿主上下文**：新增 `src/host/a3-host-context.js`（不属于 config/ledger）：稳定 hostId、宿主路径→configIdentity 映射、host-scoped ledgerIdentity、撤权墓碑。activation/task/callback 都捕获三种身份，gate 每次从当前 hostContext 重算并核对；同目录/新路径复制 config+ledger、仅复制 ledger、换宿主、撤权后恢复旧账本都被拒（config-identity-changed/ledger-identity-changed/host-identity-mismatch/authorization-revoked）；正常重启保留，activationId 随机且旧账本不回滚 tombstone。**此 hostContext 为隔离替代，不是真实 DSH 身份证明。**
- **A3-02 anchor 周期与去重**：`authorize({sessionId,intervalMinutes})` 以授权成功 UTC 为 anchor；`nextDueAt`/`scheduleNextPeriod` 由 anchor+cadence 算出下一周期（不使用调用方 due 或 A2 preview 周期）。稳定 `periodId` 含 host/config/ledger identity、activation/task、authorizationVersion、dueAtUtcMs；锁内持久 periods，重复入队/两实例并发/重启后重复均只一条 callback、至多一次合成 sink；不同合法周期各一次。
- **真实宿主投递前拦截审计**：读取安装的 `@deepseek-ai/dsh-schedule` 0.3.0-rc.4 源码；`send()` 先 `agent.followup(message)` (runtime.ts:389) 再 `sessions.flush` (393)，runtime 无 `ctx.emit`，唯一 `schedule/resolve-agent` waterfall (index.ts:78, runtime.ts:499) 只传 sessionId，无 taskId/授权/身份上下文。结论：**没有可靠受支持的 pre-visible gate，停止真实接入**；未创建真实 schedule 任务、未读真实任务列表、未测真实计划/实际触发时差。只读证据见 `Soulheart-4.2.0-A4-host-probe.log`。
- **A3 独立复核 R1 加固**：hostContext 由仅查墓碑升级为权威签发/登记 activation（host-issued id、config/ledger/session/task/configRevision/anchor/interval/authVersion/status）；gate 校验 `hostActivation` 登记，改写旧账本 activationId 得 `activation-not-registered`，字段/版本不符拒绝；resume 的 authVersion 由 host 递增；pause/resume/revoke 验证上下文。`status()` 改用只读 peek（不写 config mapping）；authorize 拒绝 NaN now。新增篡改 UUID/登记不匹配/只读 status 回归。

### A3 迟到宽限、A4-02 与 DSH rc.5 兼容（2026-12-24）

- **5秒迟到宽限（用户明确许可）**：`A3_LATE_DELIVERY_GRACE_MS=5000`；普通 `processDue` 早到仍 not-due，`due..due+5000ms` 可交付一次，`due+5001ms` 起仍为 overdue 不补发；不可由 config/ledger/callback 放大。
- **A4-02 重启对账修复**：`reconcileAfterRestart` 使用恢复专用 gate；发现并修复恢复时旧 queued callback 在4ms/2s/5s迟到内被 allowed 的漏口。恢复路径任何 `now > due`（哪怕1ms）都 overdue/missed、sink=false；普通路径保留5秒宽限。同延迟 [4,2000,5000,5001]ms 矩阵、重复对账0、未来周期只 allowed 一次均有回归。A3 20/20、全量258/258。
- **A4-02 结项（Lumen 独立复核，2026-12-24）**：对提交 `f246a9f` 的定向复核判定通过，建议关闭该 P1；独立 A3 20/20，14组普通/恢复时点补充复测一致。归档日志改用含 A4-02 回归的258项日志（`docs/evidence/a4-02-closure/final-check-258-f246a9f.log`）；旧256项附件不作为最终计数。
- **DSH 0.3.0-rc.5 兼容 smoke**：rc.5 先拒绝精确 `engines.dsh=0.3.0-rc.4`（incompatible-version），改为 `^0.3.0-rc.4` 后临时 `sdk-minimal` profile 安装成功，dump 含 Soulheart 行，brief boot exit0/stderr空；rc.5 A4 live 的3次合成心跳、暂停/撤权/静默独立拒绝与重载旧due overdue+新allowed结果与 rc.4 一致。见 `docs/4.2/4.2.0-a4-live-heartbeat.md`、`docs/evidence/dsh-rc5-compat/`。仅 Windows 安装/启动/A4 smoke，不是 rc.5 完整 UI 验收。

### A 模块产品化 — 正式内部心跳入口（2026-12-24；首轮 b2f9f8e）

- **正式 Host 心跳服务** `src/host/a-heartbeat-service.js`：默认关闭；A 配置保存/撤销/恢复与持续授权分离；Dashboard RPC `confirm:true` 或 Agent 工具 Host `allowed-once` 才可 authorize/pause/resume/cancel；Agent 会话取可信 `exec.agent.session.id`，模型不能自选会话或自造审批。真实 Host `ctx.timer.timeout` 通过可选 `ctx.get('timer')` 使用；`ctx.effect` dispose；已有 provider 时重复 apply 不重复注册。
- **启动先对账**：`reconcileAfterRestart` 后 arm；普通 0–5000ms 宽限保持，重启任何正迟到 missed。配置修订/会话失效自动暂停并阻止 resume；旧账本恢复不能复活已撤权计划；清理先 revoke 再 disarm，disarm 失败返回 `timer-cleanup-failed` 且不谎报完成。
- **两个入口**：Routine Dashboard 加 A 心跳卡（状态/原因、范围、会话/周期、授权说明确认、下一次正式计划、最近结果、暂停/恢复/取消）；新增 5 个 Agent 工具（status 只读，其余 Host approval）。保存/撤销配置时预览与历史提示现有授权将暂停、需重新确认，不自动启用新计划；配置管理在 timer 不可用时仍加载。
- **验证**：`tests/a-heartbeat-service.test.mjs` 10 项、`a-heartbeat-tools.test.mjs` 2 项、RPC/UI/host-registration 增补；全量 **273/273**（Node24.21）。隔离真实 DSH 0.3.0-rc.5 多进程 live：默认off→确认授权→退出→重启旧due+2583ms仍 missed（0 accepted）→下一合法due +3ms accepted 1→暂停持久→取消 revoked→恢复旧ledger被host tombstone拒绝；另 reload live 验证 duplicate sameProvider/onlyOneTimer、卸载后provider消失、重载后同due只 accepted 1。详见 `docs/4.2/4.2.0-a-productization.md`、用户指南与 `docs/evidence/a-product-live/`。未验证：真实浏览器点击式 UI、系统休眠、硬杀/断电、其他 0.3.x/Linux/macOS、真实用户数据/消息。

### A 模块产品化复核修复 — A-PROD-01 / A-PROD-02 / A-EVID-03（2026-12-24；受测修复提交 81efeee）

- **A-PROD-01（P1）**：普通 `processDue` 和启动 `reconcileAfterRestart` 接收前，用当前 active activation 的 activationId/sessionId 读取宿主会话校验快照并传给 A3 gate；会话缺失/查询失败/快照不匹配均阻止接收并保留原因。`inspect` 仍在拒绝后自动暂停显示 health；不再依赖先调用 `viewState`。A3 gate 的 `sessionCheck` 是可选参数，隔离旧测试默认不变。
- **A-PROD-02（P1）**：账本缺失但 Host context 仍有同 host/config/ledger 绑定的 live 授权时，view 显示 `needs-attention / host-authorization-without-ledger`、仅可取消、禁止直接重新授权。`cancel` 先按精确绑定持久撤销 Host 授权（写 status=revoked、revokedAt、revoked 集）再清 timer，返回 `recoveredHostAuthorizationWithoutLedger:true` + activationId；真正首装重复取消仍 `alreadyOff`，其他 config/ledger 的授权不受影响；恢复旧 ledger 后再启动仍 off/authorization-revoked、无 timer、0 accepted。
- **A-EVID-03（P2）**：live runner 在造证据前记录 `testedCommit`、`worktreeAtStart`，安装后计算实际安装包 runtime digest（45 files，sha256 9353af87…）并随四阶段/ reload 结果同一 buildIdentity。修复后 live 从干净 `81efeee05803ca43366bf89e301e8b9186fd17aa` 启动：旧 due 重启后 missed（0 accepted，start view oldDue+2742ms）、下一合法due +14ms accepted 恰1次、pause 跨进程保持、cancel revoked、旧ledger恢复 off/revoked；reload 同 digest / duplicate sameProvider+onlyOneTimer / 重载后 +13ms accepted恰1次。
- **验证**：`tests/a-heartbeat-service.test.mjs` 12项（新增 A-PROD-01 五路径组、A-PROD-02 完整反例组）；全量 **275/275**（Node24.21）。新证据 `docs/evidence/a-product-live/run-20261224054216/`、`reload-20261224054435/`；详见 `docs/4.2/4.2.0-a-review-fix.md` 与 `final-check-275.log`。Lumen 环境的6项 baseline quarantine/rename 差异本机未复现，保留为环境差异。未重新验证项与原边界相同（真实浏览器 UI、系统休眠、硬杀/断电、其他版本/平台、真实数据消息）。

## [4.1.1] - 2026-12-23 (not separately released; included in 4.2.0)

> 状态：4.1.1 未单独发布；未单独打 tag 或 npm publish。其修复随 4.2.0（2026-12-24）交付。

### Fixed

- **SH-001 — 历史记录一致性**：setup / schedule / daily 的 preview→apply→undo 历史改为按文件锁事务化、按 planId 增量合并；两个并发实例的历史记录不会互相覆盖，清空后旧实例的迟到提交/撤销不能复活已清除记录。清空代次只由 clear/reset 改变；历史文件删除的旧语义不变，清空边界保存在无正文的 `.clear-epoch.json` 标记中。
- **SH-002 — 历史留存回执**：apply/undo 回执明确区分业务写入成功与历史实际留存（`history.status` / `history.persisted` / `undo.availableNow` / `undo.survivesRestart`）；无历史、损坏、写失败和按保留规则未留存不再被误报为“重启后仍可撤销”。
- **SH-004 — 过期预览占用**：setup / schedule / daily 的过期预览在访问时清理，不再保留 before/after 正文；有效预览上限 100，超限返回 `preview-limit-reached`。
- **SH-006 — 无历史模式接口**：无历史文件的 `clearHistory` / `resetHistory` 返回明确无操作结果，不再抛 TypeError；其 `save` 不再被解释为已持久化。
- **SH-005 — H/F 规范对齐（兼容性调整）**：H 改名为“记忆管理与长期理解”，F/H 移除 `dsh-memory-engine` 依赖与旧 `memory_save`/睡前小记职责说明，改为 Soulheart 自主记忆方向与“仅在授权内向 H 共享”；client 中英文提示不再要求第三方记忆插件。`requiresMemory` 字段与 schema 暂保留以兼容旧清单/校验器。
- **R2-01/02 回归**：清空代次不再因普通提交递增；clear 的旧文件删除契约和重复清空 `cleared:false` 保持兼容；新增单进程与 Windows 跨进程并发、清空中断、双撤销与旧实例回写回归。
- **R3-01 — 清空代次可信校验（P1）**：三个计划服务为每条已载入/已提交的持久记录保留来源代次；列表、详情、验证和撤销先核对当前代次。外部清空后（即使随后损坏账本、再 reset）旧缓存不能展示、撤销或写回；移除 reset 后重用旧缓存的兼容例外，保留同一代次的损坏恢复正例。
- **R3-02 → R4-02 — 回执与实际撤销一致**：保存成功、同代可信的 failed / blocked（epoch 已知）以及 disabled 记录按各自真实能力给出 `availableNow`；`not-retained` 与 epochUnknown 明确为 `availableNow:false`，直接撤销、先查询再撤销、Dashboard 与重启路径一致。setup 补上与另两域一致的 `undo` 回执。
- **R3-03 — 并发预览上限**：三域在异步计算完成后、插入前同步复检容量；并发 105 次最多成功 100 次，其余 `preview-limit-reached`，过期清理后名额可复用。
- **R3-04 — 代次标记损坏保护**：区分 epoch 标记异常与正文损坏；`history-epoch-invalid` / `history-epoch-unreadable` 时 `reset`/`clear` 返回 `history-epoch-unresolved` 且不改文件、不隔离健康账本；client 显示独立提示并隐藏隔离按钮。
- **R3-05 — 可控时钟**：history 的 30 天保留窗口使用服务注入的同一时钟；新增 cutoff 前/恰好/后 1ms 与不同宿主日期测试，避免测试随系统日期漂移。
- **R4-01 — 跨域清空/重置预检与部分完成回执（P1）**：clear/reset 生成任何变更前先检查三个目标域；任一域代次未知（或 clear 遇到 blocked）整体拒绝并保持所有文件不变。通过后逐域锁内执行并记录 `executed/changedFiles/stage/markerWritten/clearEpoch`；任一失败则报告 `partial`、`changedFiles`、`failedDomain`、`changedDomains`、`notAttemptedDomains`、逐域 `results` 与安全重试提示；标记已写而删除/隔离失败不再报成“未改文件”。
- **R4-02 — 两种剩余的不可兑现回执**：apply 时 epoch 标记未知、或记录被保留规则裁剪，不再承诺立即可撤销（不登记可信缓存、`availableNow:false`）；直接调用、先 list/describe、changes.undo 和重启后的实际撤销一致。
- **R4-03 — 运行中逐域告警**：history 的当前读告警与上次写入失败分开保存，snapshot/list 实时刷新（损坏与修复无需重启）；快照新增 `historyWarnings`（按域、read/write），旧 `historyWarning` 取最高优先级（epoch 先于普通损坏）。UI 按域显示；epoch 异常时隐藏 reset/clear；普通读取损坏仍可 reset；部分完成回执会刷新并展示失败域/未执行域。
- **R5-01 — 隔离未完成/崩溃恢复（P1）**：损坏历史和重置顺序改为“写 content-free `.reset-pending.json` → 隔离改名并校验原件 SHA-256 → 推进 clear-epoch → 删除 pending”。改名/校验/epoch/清理任一中断，重启后仍以 `history-reset-incomplete` 阻塞、epoch 不可信、旧缓存不能回退，新写与 clear 不能覆盖原件；再次 reset 从 pending 恢复并保留/核验隔离副本。此前“代次先推进，隔离失败后重启把旧账本当已清空”的 R5-01 路径已封闭。
- **R5-02 — 操作返回快照的告警字段**：普通 snapshot 与所有 RPC mutation 的嵌套 snapshot 共用 `changeService.viewState()`，同时带 `changes`、`historyWarning`、`historyWarnings`；再次直接 snapshot/修复标记后字段与按钮一致。
- **R5-03 — 刷新失败不覆盖操作回执**：History reset/clear 先设置并展示操作结果（成功、预检拒绝、部分完成及已改/未执行域），再独立刷新 snapshot；刷新失败只追加“请手动刷新，不要重复操作”的提示，不再被 `historyClearFailed` 等覆盖。
- **R6-01 — 恢复不覆盖唯一隔离副本（P1）**：有 pending 时的恢复先比对原路径、目标隔离路径的存在性与内容；两者都在（即使相同）或任一不符都返回 `history-reset-conflict` 且不改文件；仅原件在时必须经尺寸/SHA-256 核验且目标不存在才改名；仅目标在时同样双核验；两者都缺则 `recovery-missing`。重试/重启均不能覆盖证据。
- **R6-02 — 隔离按事件顺序保留五份（P1）**：新增无正文的 `<history>.quarantine-index.json` 记录隔离事件顺序；每次成功隔离把已核验的当前副本追加并保护，裁剪只删最旧的五个以前事件，当前隔离路径不会出现在 `removedQuarantines`。旧文件无 index 时用 mtime/名称引导；原文件的未来/倒序/相同时间戳不再决定去留。
- **R6-03 — 清空代次单调与双校验**：恢复只接受前一代（`nextEpoch-1`）或目标代（`nextEpoch`），只在前一代时写新值；更高代、不相邻旧代、不可读/无效代次都返回 `epoch-conflict` 且不回写更低值、不删 pending；隔离原件须同时匹配 `originalSize` 与 `originalSha256`。
- **R6-04 — 本次写入与既有 pending 分开计数**：pending 文件损坏（无效 JSON/字段缺失/不可读）报 `history-reset-pending-invalid`，reset 返回 `pending-invalid` 且本次 `changedFiles:false`、聚合不把它算入 `changedDomains`/`partial`；先前域确实改动时仍如实汇总。UI 对损坏 pending 隐藏隔离按钮并给“保留文件、核对来源”提示，不再建议盲重试；聚合新增 `failureStage` 供该判断。

### Tests

- `tests/history-consistency.test.mjs`：双实例合并、跨实例清空/撤销、并发撤销、apply 回执四态、保留裁剪、预览清理/上限、无历史契约、清空中断恢复与 Windows 跨进程提交；补齐 R3-01 三域清空+损坏（reset/不 reset/重启）、服务层写入后并发清空、R3-02/R4-02 三域六状态×四条撤销路径、R3-03 并发 105、R3-04 代次异常交叉矩阵、R3-05 共享时钟；R4-01 三域×invalid/unreadable×首中末预检矩阵、clear/reset I/O 故障注入与部分完成、R4-03 运行中损坏→修复→刷新、多域告警优先级。
- `tests/change-history.test.mjs`：更新 reset 后旧缓存失效、写失败现在区分 read/write 告警的预期，新增 R3-05 30 天边界（不同宿主日期）、R4-03/R5-03 按域告警、R5 刷新失败/隔离未完成 UI 文案断言。另补不 reset 时重启后新写不回旧正文、备份缺失的 schedule 用例。全量 `npm run check`：201/201 通过。
- R5 新回归：`tests/history-consistency.test.mjs` 三域×无效条目/重复 ID/非法 JSON×隔离改名失败矩阵、pending 恢复、代次推进后中断恢复、旧缓存拒绝/新写 blocked/clear 预检拒绝；`tests/rpc.test.mjs` 的 mutation nested snapshot 带全部告警字段。
- R6 新回归：三域×六种双文件存在/内容组合的恢复不覆盖冲突矩阵、三域六次实际隔离的时间逆序/相同/未来 mtime 与第七次恢复路径的「最新五份按事件序」、三域×六种代次/长度冲突、三域×四种损坏 pending 与聚合先前域已改仍如实 partial。`tests/change-history.test.mjs` 更新 R6 新 UI 条件断言。

## [4.1.0] - 2026-12-21

> 状态：**2026-12-21 正式发布**。GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.1.0>；npm：`dsh-whale-soulheart@4.1.0`（latest）。

4.1.0 是产品化正式版：让普通用户可以通过 DSH 的 Agent 帮助，或使用独立 Document Mode，完成安装、初始化、客制化并持续使用 Soulheart。Document Mode 与 Plugin Mode 并行；写入前说明并请求用户确认，支持预览 → 授权 → 应用 → 验证 → 撤销；数据保存在本地，可备份、可恢复。

### Included

- 汇总 4.1.0-rc.1 至 rc.4 的改动：readiness 与 Start 引导、Agent 协助的环境检查/安装/启用/安全初始化、作息/今日计划/待办的受控客制化与撤销、Dashboard 真实状态与数据管理、Document Mode 独立界面（初始化、编辑、导入/导出、备份/恢复）。
- 第二轮独立用户测试的反馈处理：Document Mode 在缺失父目录下创建安全默认状态/导入的阻塞已修复；ui 错误提示滚动到可见位置。
- F-02 决策（晟恩，2026-12-21）：R1=A、R2=A、R3 接受边界；损坏历史重置确认已说明每类仅保留最近 5 份隔离副本，更旧会被永久删除。
- 公开范围与边界见 [README](README.md)、[4.1 实现状态](docs/4.1/4.1-implementation-status.md) 与 [验收矩阵](docs/4.1/4.1-rc1-acceptance-matrix.md)。

### Scope boundary

Memory Core / Memory Bridge 及更广的记忆生态属于 4.2 方向，不是 4.1.0 的发布内容。4.1.0 只在已声明的 Windows x64 + DSH 0.3.0-rc.4 兼容范围内声明支持。

## [4.1.0-rc.4] - 2026-12-21 (unpublished candidate)

> 状态：**4.1.0 候选包，尚未发布；未打 tag、未 npm publish。** 本版加入晟恩决定的 F-02 残余风险处理，并更新测试验收记录。

### Changed — F-02 decision

- F-02 决策（晟恩，2026-12-21）：**R1=A，R2=A，R3 接受边界**。这些是接受的残余风险，不构成发布批准。
- R2=A 的条件已落实：Start 对损坏历史的确认提示现在明确写出，每次隔离每个历史类别只保留最近 5 份损坏副本，更旧的副本会被永久删除；中英文文案同步。新增静态回归断言。
- 记录：测试机不在本机；任务卡在晟恩的观察下完成。他审查全程后判定普通用户加 DSH 可以完成安装与使用。

## [4.1.0-rc.3] - 2026-12-21 (unpublished candidate)

> 状态：**4.1.0 候选包，尚未发布；未打 tag、未 npm publish。** 本版修复第二轮独立测试中任务 4 的 Document Mode 首启阻塞。

### Fixed — second independent test

- 在尚无 `Documents\Soulheart` 文件夹的干净账号中，Document Mode 的“创建这个安全默认状态”以前会写入失败，界面只在页面顶部（可能在视野外）显示错误，看起来像按钮没有反应。现在只在用户明确确认、且目标仍不存在后，递归创建缺失的父文件夹，再沿用原有原子写、回读验证和不覆盖检查。
- 同样允许“导入到不存在的路径”在确认后创建缺失的父文件夹；已有目标仍拒绝覆盖。
- 页面错误提示会滚动到可见位置；新增父目录缺失的 init/import 回归测试。

## [4.1.0-rc.2] - 2026-12-21 (unpublished candidate)

> 状态：**4.1.0 候选包，尚未发布；未打 tag、未 npm publish。** 此版本包含第一轮真实独立用户测试后的可用性文案修正，尚无发布批准。

### Fixed — usability (from the first independent session)

- `soulheart_readiness` 在 `overall:"ready"` 时返回 `nextStep.guidance`，直接说明可以打开总览，或对 Agent 说一句示例修改并在写入前要求预览；readiness 工具说明要求 Agent 转达这个下一步。
- Document Mode 导入时若目标文件已存在，明确提示到上方“文件绝对路径”填一个尚不存在的新路径、点“切换到这个路径”再导入；仍绝不覆盖。
- Start 页 Agent 接入范围下补充审批策略提示：若修改被自动拒绝，检查 DSH 当前会话是否设为“从不询问”，它需要允许逐次确认。
- 测试任务卡补充可直接照做的 Document Mode 打开、导入到新路径与拒绝/错误恢复步骤（测试材料，非产品功能）。

## [4.1.0-rc.1] - 2026-12-20 (unpublished candidate)

> 状态：**4.1.0 候选包，尚未发布；未打 tag、未 npm publish。** 当前正式稳定版本仍是 4.0.3。候选验证与发布前缺口见 [4.1 实现状态快照](docs/4.1/4.1-implementation-status.md)。

### Added — in development

- **共享 readiness 基础（4.1 产品化第一段）：** 新增共享 `buildReadiness` / runtime 采集，以真实 Node、平台、已声明的 DSH 兼容目标、数据/设置状态和可用模式生成 `ready / needs-setup / needs-attention / blocked` 与下一步。Host snapshot 与 Document Mode CLI 现在使用同一判断。
- **Plugin Mode「开始」页：** 新增首屏引导，展示环境/数据状态与下一步；未配置或缺失时先预览“安全默认状态”，再经用户确认调用既有的不覆盖、写后校验 `state.initialize`，成功后重新读取并给出“打开总览”。未就绪状态默认进入“开始”，已有有效数据保持默认总览。
- **Document Mode `status [file] [--json]`：** 不需要 DSH 的只读 readiness 入口，报告环境、数据状态和下一步，不创建或改写文件。
- **受控 Agent 初始设置闭环（开发中，仅涵盖安全默认初始化）：** Host 新增内存 setup plan 与 5 个原生 DSH 工具（readiness / preview / apply / verify / undo）。preview 不落盘；apply/undo 必须由 Host `approval.request` 给出 `allowed-once`，并复核 plan 未过期、base status/revision/path 未变化；写后读回验证；undo 仅在 revision 仍是本 plan 创建时移除，并恢复先前数据源选择，遇到后续改动即冲突且不改文件。完整自然语言客制化与通用配置版本系统尚未实现。
- **受控 Agent 作息修改（开发中）：** 在已有有效状态下，新增 schedule preview/apply/verify/undo 及 4 个原生 DSH 工具，只接受 `sleep_at` / `wake_at`（不接受任意路径或 JSON）；preview 不写盘、apply/undo 需新的 Host `allowed-once`、revision 过期/变化即拒绝；apply 保留未知字段并创建备份，verify 比对真实读回值，undo 仅在 revision 未变时恢复该次备份（随后改动即冲突）。完整客制化/通用配置系统仍未实现。
- **真实 DSH 宿主 smoke 发现并修复的工具注册时机：** 在隔离 DSH web profile（临时 `DSH_HOME`，不动当前 profile）实际加载本分支时，`apply(ctx)` 早期的 `ctx.get('tools')` 为 undefined，工具会被静默漏注册；改为 `ctx.inject(['tools'], ...)` 服务就绪后在 scope 内注册并用 `scope.effect` 清理。修复后在真实宿主 probe 中取得 9 个 Soulheart 工具且 approval 服务可用；仅验证到加载/注册，真实 approval 对话与模型调用尚未验证。
- **Start 页“可以直接对 Agent 说”：** 按 readiness 展示可照说的自然语言示例（未设置时预览安全初始化；就绪时改作息或撤销），中英双语，说明 Agent 会先读状态/生成预览、写入前由 DSH 请求授权且可拒绝；明确目前只接入安全初始化和作息修改，其他客制化仍在开发中。
- **Dashboard 最近修改与直接撤销：** Host snapshot 带出内存中的 setup/schedule plan 列表（含待确认/已应用/已撤销/过期状态）；Start 页显示最近5条，已应用项可在二次确认后通过 `changes.undo` 由用户直接撤销（仍校验 revision/source，不绕过原子写与回滚）。Agent 调用的 undo 仍必须经过 Host approval；新 RPC 的所有变更 snapshot 都带最新 changes。仅覆盖当前 Host 进程内的 plan，非持久历史。
- **受控变更历史的持久化：** setup/schedule 的已应用/已撤销/撤销部分失败 plan 分别持久化到设置目录的 `setup-plan-history.json` / `schedule-plan-history.json`（原子写、preview 不落盘）；Host 重启后仍可在 Dashboard 看到并尝试撤销，仍要 revision/source/备份匹配才执行。历史文件写入失败不阻断主状态写入；snapshot 会带 `historyWarning`，Start 页面显示“当前修改成功但重启后可能无法撤销”的告警。
- **受控 Agent 每日计划修改（开发中）：** 在已有有效状态下新增 `today_plan` 字符串与 `pending` 字符串数组的 preview/apply/verify/undo 及 4 个 DSH 工具；仅接受这两个字段，preview 不写，apply/undo 仍需 Host approval，保留未知字段，无变更/无效类型/过期/stale 都拒绝。变更历史与持久化也纳入每日计划，Dashboard 可直接确认撤销。
- **Document Mode 备份查看/恢复：** 新增 `backups <file> [--json]` 与 `restore <file> <backupName> [--dry-run]`；仅接受同目录匹配 `<file>.bak-…` 的备份名并校验备份内容，按当前 revision 并发保护、原子写回、回读验证，且恢复前再备份当前内容。不是任意文件复制/覆盖入口。
- **数据源页错误说明：** SourcePanel 在 invalid-json / invalid-shape / incompatible-version / unreadable 状态下也会显示现有 Notice 的标题与说明（例如不显示部分状态、修复后刷新），不再只有一个状态标签；仍不自动改写文件。
- **P0-1 Agent 安装/启用试点（开发验证）：** 在全新、无可预装 Soulheart 的临时 DSH web profile 中，真实模型经 DSH 官方 `plugin_manager` 先只读检查并说明，再经 9 次真实审批（含第7次 `install_bundle`）安装本地开发目录；`application:"applied"`、bundle/插件行活跃、实际 `soulheart_readiness` 返回 `ok:true`，临时 state 仍不存在（未静默初始化）。新增 [Agent 安装与启用流程](docs/4.1/4.1-agent-installation.md)、[审查后续问题清单](docs/4.1/4.1-follow-up-issues.md)，并修正 README 的 4.1 开发状态与安装入口。仅本地路径试点，不是发布。
- **Document Mode 普通用户图形入口（P0-2 第一版）：** 新增仅监听 `127.0.0.1` 的独立 Node HTTP 服务（随机访问 token）、内嵌无外部依赖 HTML UI、Windows `Start-Document-Mode.cmd` 双击启动。图形界面支持状态/路径、安全默认初始化、字段白名单的预览→确认→原子写→回读验证、备份列表与确认恢复、目标缺失时校验导入已有 JSON、导出当前已验证 JSON；未知字段保留，invalid 文件不会被编辑/覆盖。复杂导入导出参数仍由 CLI 承担；不引入 DSH 依赖。
- **变更历史损坏检测（F-01 第一阶段）：** `plan-history` 区分缺失/不可读/非法 JSON/版本不符/结构不符/无效 plan 条目；检测到损坏时设置专用 warning、保留并禁止覆盖原历史文件（主状态修改继续成功且回读），Start 页面显示损坏提示。测试覆盖所有损坏种类、不可读目录、拒绝写入与成功应用后的告警。
- **变更历史损坏恢复（F-01 完成）：** Start 的损坏警告新增两步“隔离损坏历史并重新开始”控件，经 `changes.resetHistory`（必须 `confirm:true`）把损坏文件改名到同目录 `.corrupt-…` 隔离保存（不覆盖），清除阻塞/告警，状态文件不变；后续修改可重新写入有效历史。新增 service/RPC 测试与真实 DSH UI 验证。
- **变更历史隐私留存与清空（F-02 部分）：** 新增隐私留存政策；`plan-history.save()` 写入时仅保留每域最新100条与30天内记录；Start 新增两步确认的“清空已保存的修改历史”（`changes.clearHistory {confirm:true}`），删除已保存历史文件与内存记录但不改 state/备份；测试覆盖上限、年龄裁剪、确认与 RPC，真实 DSH UI 验证清空成功。绝对路径/隔离文件清理/隐私 canary 日志仍为后续项。
- **DSH 版本兼容判断（F-03）：** readiness 使用与 DSH 一致的 semver + includePrerelease 规则：有 `engines.dsh` 时单独判定（含 workspace 不兼容），否则检查所有 `@deepseek-ai/dsh*` peer（peer 的 `workspace:*|^|~` 表示当前运行时）；输出 requirements/unmet/requirementSource，invalid manifest 保守标记；新增 `semver@7.8.6` 运行时依赖。默认仍仅声明 Windows/DSH 0.3.0-rc.4 实测，DSH 官方安装/启动结果保持权威，无自动版本豁免。
- **历史隔离留存与路径显示（F-02 续）：** 每次再次隔离同一域的损坏历史时，仅保留最新5份 `.corrupt-*`（更旧文件删除并报告）；Start 的初始化变更行只显示目标文件名，不再展示完整绝对路径（完整路径仍留在本地 history/snapshot 供撤销校验）。
- **范围调整：** 4.1 主线改为现有能力产品化与零门槛使用；早期 Multi-Provider Memory Compatibility 设计稿保留为 4.2 方向输入，不再作为 4.1 公开定位。4.2 仅保留高层次方向，尚未实现或承诺。

## [4.0.5] - 2026-12-21

> 状态：**文档同步补丁，无运行时代码变化。**

### Changed

- 将中英文 README 的 4.1 预告更新为经确认的原文，说明 4.1 产品化方向、范围与当前状态。
- 当前正式版本指针更新为 4.0.5。

## [4.0.4] - 2026-12-21

> 状态：**文档同步补丁，无运行时代码变化。**

### Changed

- 更新中英文 README、ROADMAP 与文档入口的 4.1 预告：4.1 做产品化；Memory Core、Memory Bridge 与更广的记忆生态属于 4.2 方向。
- README 与文档入口不再把旧 Multi-Provider 设计稿列为当前 4.1 计划；详细历史资料保留在仓库中。
- 当前正式版本指针更新为 4.0.4；4.0.0 仍是功能基线，4.0.3 是上一 Windows CI 稳定性维护版本。

## [4.0.3] - 2026-12-20

> 状态：**2026-12-20 正式发布**。GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.3>；npm：`dsh-whale-soulheart@4.0.3`（latest）。仅 Windows CI 稳定性修复与回归测试，不含 4.1 新功能；不改变功能基线、协议范围或平台兼容声明。

### Fixed

- **Windows 锁外 state-lock canonicalization 与并发 rename 的 EPERM 竞态。** `canonicalStateFilePath` 在 Windows 改用 Node JS `fs.realpathSync` 而非 `fs.realpathSync.native`：native 经 libuv 以零共享模式打开目标文件，在写锁取得前可能阻塞另一个 writer 的原子 `rename(temp, target)`（`ERROR_ACCESS_DENIED` → `UV_EPERM` / -4048）。JS realpath 使用 lstat/readlink（含 `FILE_SHARE_DELETE`）并继续解析 junction 与路径别名；其它平台保持 native。**没有加入重试、没有吞掉 EPERM，未改变并发测试强度或提示边界。**

### Tests / verified scope

- 新增回归测试：Windows 下不再调用 native realpath；并发 canonicalization 下 500 次原子 rename 不出现 EPERM；既有 junction 断言改为比较解析后的同一真实路径。
- Windows GitHub Actions（Node 22.16.0、npm 10.9.2）：`npm test` 与 `npm run check` 均为 117/117 pass、0 fail、0 skip；Linux 为 117 tests / 107 pass / 10 Windows-only skip / 0 fail。同一 Windows runner 连续 12 轮 interprocess 并发压力测试通过，0 EPERM。
- 完整调查、首次执行日志与验收记录见 4.0.3 发布报告；仍未验证的平台不声明兼容。

## [4.0.2] - 2026-12-20

> 状态：**2026-12-20 正式发布**。GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.2>；npm：`dsh-whale-soulheart@4.0.2`（latest）。仅包含 4.0.x 数据安全修复，不包含 4.1 新功能；功能基线仍为 4.0.0。

### Fixed

- `restoreBackup` 在写入后验证失败时，回滚到恢复前的文件内容并读回确认；原内容为合法状态或 invalid JSON 时都按原始字节恢复。`migrate` / `restoreBackup` 共用回滚路径，并以本次写入的 revision 做并发保护，不覆盖更新的写入。
- missing-source 恢复在写后验证失败时，使用同目录 quarantine：先原子 rename，再检查实际隔离文件的内容；内容匹配才删除隔离文件，内容不匹配则用原子 `link()` create-if-absent 放回，原路径被新文件占用时绝不覆盖。失败时保留隔离文件并返回 `quarantinePath`。
- 回滚结果分开报告：`restored` 仅在回滚动作成功且读回确认后为 true；新增 `rollbackWritten`、`rollbackVerified`、`originalState`、`reason`、`rollbackDetail`、`cleanupPending`、`externalFileRestored`、`quarantinePath`。`restoreBackup` 的 verify-failed 结果与磁盘状态一致。
- 新增故障注入测试：合法/invalid-json 回滚、并发新写保护、missing-source 隔离恢复、quarantine 与 link/清理失败、unlink 前外部创建新文件、in-place rewrite、真正的临时文件原子 rename 替换、恢复期间原路径被新文件占用等。
- 同步修正正式安装命令和 package metadata：安装目标改为 4.0.2；`keywords` 去掉 `documentation`、`prototype`，改为 `continuity`、`local-first`。

### Tests / verified scope

- 最终候选树上 `npm run check`：**115/115 tests**，77 Markdown / 422 links / 22 JSON，build:check 与 Schema 55 例通过。完整命令/环境/结果见本次候选交付的测试报告；已实测平台为 Windows 11 26200 + Node 24.21.0，POSIX 未运行。
- 并发保护、quarantine 的边界和未验证事项（已打开可写文件句柄、持续替换、hardlink 能力、最终读回后的新写入、崩溃/掉电、真实 Desktop 故障注入、备份保留策略、rc.3 实机等）详见维护报告；**本版本不宣称消除所有 TOCTOU 风险。**

### Not included

- 不包含 4.1 产品功能、Memory Core/Memory Bridge 实现、A–H 新增模块或 DSH rc.3 兼容声明；这些既有未完成项仍在维护路线图中。

## [4.0.1] - 2026-12-20

### Fixed

- **纯文案/文档补丁，无运行逻辑或协议变更。** 修复已发布包内的过期插件文案：`locale/zh.json`、`locale/en.json` 与 `package.json` 的 description 不再称 Candidate/开发中；Client 头部改为“DSH 原生插件 · 4.0 系列 / 正式版”（英文 `Native DSH plugin · 4.0 series` / `Stable`），并重新构建 `client.js`（版本 4.0.1）。
- 4.0.1 tarball 的包内 README 重新带入发布后更新版（双模式、明确限制、v4.1 预发布规划均标明未实现），并链接当前补丁 Release。
- 版本号更新为 4.0.1；双模式、数据源/安全边界与 A–H/Phase 0 功能范围不变。

## [4.0.0] - 2026-12-19

> 状态：**2026-12-19 正式发布**。GitHub Release：<https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.0>；npm：`dsh-whale-soulheart@4.0.0`（latest）。以下保留审查阶段条目；其中“尚未发布 / READY”等是当时时点记录。

- Candidate 4.0 双模式基础：新增独立 [protocol/](protocol/README.md)，共享状态 Schema、A–H 模块定义与用户扩展规范；插件从该目录读取定义。
- **第五轮（发布准备）**：修复 Windows 目录 junction 路径别名绕过并发锁——`canonicalStateFilePath()` 用 `realpath` 归一，锁、进程内队列、临时文件、备份、读写统一使用一次解析的 canonical 路径；修复前后 8 轮探针对照及边界见[Report](docs/candidate-4.0.0-release-readiness.md)。
- **第五轮**：新增无 DSH 的 [Document Mode CLI](docs/document-mode.md)：`read / init / set / import / export`，共享 Schema、保留未知字段、原子备份写与 no-overwrite 导入/导出；用户扩展继续由 `check-extension.mjs` 独立校验。
- **第五轮**：在隔离的真实 Electron 桌面主窗口（不触碰真实 profile/凭据）验证原生文件选择器取消、有效导入、坏 JSON、缺必需字段、版本不兼容、ACL 拒读、System32 目标拒写和完整退出/重启恢复。新增 19 张桌面证据截图。
- **第五轮**：按任务书统一署名（晟恩 — Project Planner；大肥鱼（DeepSeek Harness）— Co-creator & Frontend Developer；Lumen（OpenAI）— AI Technical Reviewer & Architecture Advisor），同步 README、English README、`docs/credits.md` 与 Wiki；补充 [A–H 模块状态](docs/a-h-module-status.md)。
- **第六轮（Lumen 审查阻断项）**：`package.json` 的 `author`/description 与 README/Credits/Wiki 统一；Linux 上按平台能力明确 SKIP 8 个 Windows 专属测试，保留并真实运行全部 Windows Named Pipe/junction 断言；新增能力申报测试。GitHub Actions 在 Ubuntu 与 Windows (Node 22.16.0 / npm 10.9.2) 均成功，Linux 91 pass/8 skip/0 fail，Windows 99/99。
- **第六轮**：修复 `.gitignore` 吞掉 62 个证据 .log 的问题并纳入 Git；Windows CI 下 build-check EOL（CRLF）假 stale 用归一比较和 `.gitattributes` 修复；junction 测试改为 canonical-to-canonical（兼容 runner 8.3 用户名）；CI 步骤加 timeout。
- **第六轮**：真实 Electron 主窗口重新验收通过（已有 rhythm.json 的数据源配置、原生文件选择器取消、禁用→重新启用 1→0→1 入口、重启恢复），发布前结论为 **READY — 提交晟恩作最终发布批准**；后经授权正式发布。
- 新增 Document Mode 的独立验证命令 `node scripts/check-rhythm.mjs <文件>`；只依赖 Node 标准库，不接入 DSH，不显示或修改状态正文。
- Dashboard 新增数据源页：选择/清除已保存的数据源、新建最小模板、导入 JSON 文件、预览/确认旧格式迁移、列出备份与恢复备份。
- Soulheart 本地数据源设置位于 DSH_HOME 下的独立设置文件；数据源优先级为“已保存来源 → 环境变量 → 3.4 兼容自动发现 → 未配置”。无 `rhythm.json` 也可安装、启用并打开 Dashboard。
- 受控写入：初始化不覆盖已有文件；写入前做 Schema 与 revision 冲突检查，备份、原子写入后回读；支持恢复备份。真实状态正文仍不会通过 Agent 工具或全局提示写入。
- 兼容 Windows 编辑器写入的 UTF-8 BOM；状态文件、迁移、导入与恢复统一使用同一解析边界。
- 用户扩展基础：`scripts/check-extension.mjs` 可校验扩展文件、输出模板、仅在目标不存在时初始化；官方协议与用户文件分离，自定义模块仍不会被执行。
- 模块注册规范：新增 `protocol/modules.schema.json` 与模块清单验证，限制重复 ID、未知状态字段和未开放的写入/宿主权限声明；插件加载模块清单时验证。
- 测试新增设置持久化、无文件未配置、新建、导入、迁移、备份恢复、外部修改冲突、BOM 与共享协议/Document Mode CLI。
- 在隔离 `DSH_HOME` 的 fresh Web profile 实测无 `rhythm.json` 启动、未配置展示、UI 新建模板，以及隔离 Host 重启后数据源偏好仍在；不涉及 desktop profile 或真实状态文件。
- 审查修正：`last_speak` 使用带偏移的 RFC 3339 时间，`sleep_at`/`wake_at` 使用本地 HH:mm pattern；备份恢复允许缺失目标并原样写回备份文本；写入后严格比对 SHA-256；设置支持 BOM、加路径锁、损坏时失败关闭并可显式重置；过期迁移预览会清空。
- Phase 0 记录补上 Candidate 4.0 的安全边界（只读心跳、无 Agent 工具、禁用不自动暂停宿主任务）；新增待 Lumen 的独立审查请求包，明确尚未审查。
- 新增 Candidate 4.0 阶段验证记录，逐项记录自动化、真实 UI 临时夹具、未验证项与待决定事项。
- 开发期 Ajv 8.20.0 + ajv-formats 3.0.1 交叉验证：55 例覆盖类型/必需/枚举/未知字段/日期时间/版本；修复自定义验证器对 0000–0099 年、UTC 闰秒、空格分隔的 3 类差异；Document Mode 运行时仍零依赖。
- 并发增强：在临时文件写完到替换前再加一次 revision 复检；新增外部写入与初始化时文件出现的竞争注入测试，仍明确保留检查到 rename 的窄窗口。
- RPC 收紧：拒绝原型名未知方法与非对象 payload；补充 5 项 RPC 测试与所有 mutation 的确认回归。授权仍是 DSH 已认证 owner 边界，不是独立角色隔离。
- 发布前审查材料：版本基线、并发/RPC 安全边界、Phase 0 状态（四项未通过）、新用户/旧用户/双模式/生命周期验证矩阵、4.0.1 作者署名规划（未实施）。
- 第三轮加入 Windows 命名管道跨进程锁（同机同解析路径的协作 Soulheart 写入者、崩溃自动释放、超时 `lock-timeout`），并修正锁前并发测试的备份断言；当前支持边界、外部直接修改、路径别名和非 Windows 限制均有测试与披露。
- 4.0.0 发布前最终候选：包版本升为 4.0.0（发布前候选），`engines.dsh` 仅声明已实测的 `0.3.0-rc.4`；真实 DSH 0.3.0-rc.4 / Windows 隔离环境完成安装、无文件启动、初始化、无效文件、迁移/恢复、重启、禁用/重新启用、卸载与 3.4.0→4.0.0 升级；Document Mode ↔ Plugin Mode 共享数据实测通过。
- 异常注入补测：备份 `copyFile` 失败在临时文件创建前中止；临时文件写入 `ENOSPC` 失败保持目标原样并清理临时文件。
- 第6轮自动化测试 **99 项**通过（Windows 99/99；Linux 91 pass + 8 明确 skip）；发布前结论 READY for 晟恩批准，后经授权发布 4.0.0。完整证据见 [Final Release Gate 报告](docs/candidate-4.0.0-final-release-gate.md)。

## [3.4.0] - 2026-12-19

### Added

- Phase 1.5 只读状态服务：Host 定位并校验真实 `rhythm.json`，区分成功、未配置、文件缺失、JSON 格式错误、字段校验失败、版本不兼容与不可读；失败时不返回默认状态。
- 通过 DSH Connection 通道提供受控 Host→Client 快照接口；Dashboard 展示真实状态，并保留只读边界。
- 公开 Schedule API 心跳查询：同时匹配自身任务 id、`rhythm.json` 与 Soulheart 标记后才显示任务；展示启用状态、下一次时间与最近投递，明确“已投递”不等于 AI 已完成。
- 未接通 RPC 的原子写基础设施：校验、同目录临时文件、备份、重命名、进程内串行更新与失败回滚；仅在临时测试数据上验证。
- 状态校验与规范化支持可选 `schema_version: 1`；未显式标记的既有文件按 1 读取。
- Phase 1.5 验收报告、运行截图与覆盖状态服务、心跳过滤、原子写及生命周期的 Node 测试。

### Changed

- README、路线图、文档导航与发布指南更新为 3.4.0 的 Phase 1.5 状态：真实只读状态与心跳观测已接入，写入、自动续期与记忆仍未接入。
- 文档中的当前版本由 3.3.0 更新为 3.4.0。
- 自 3.4.0 起，对外文案与 Release 标题不再附带 `V3.x` 展示简称，统一使用完整 SemVer；历史记录保留旧写法。

## [3.3.0] - 2026-12-19

### Added

- 第一版可安装的 DSH 原生插件原型：Bundle 清单、Host 入口、Client 入口、locale 与原创图标。
- 原生 Dashboard：`main` 主面板与侧栏 `Soulheart` 入口，只读 Overview 与 Modules 页面；未连接数据以“未连接 / 暂无记录”展示，不使用演示数据。
- A–H 共享模块定义与原型构建脚本（由 `src/client/index.js` 生成 `client.js`）。
- 原型说明、运行截图与 Node 测试。

### Changed

- README、路线图与文档导航改为 3.3.0 原型状态；文档协议仍保留，完整 MVP 与 Phase 0 尚未完成。
- 文档中的当前版本由 3.2.1 更新为 3.3.0。

## [3.2.1] - 2026-12-19

### Added

- 新增《Soulheart 插件化实施评估报告》（`docs/plugin-assessment.md`）与 Phase 0 决策记录（`docs/plugin-phase0-decisions.md`），并加入文档导航。

### Changed

- 作者署名加入 `lumen-openAI`，与大肥鱼并列。
- 文档中的当前版本由 3.2.0 更新为 3.2.1。

## [3.2.0] - 2026-12-19

### Added

- 新增英文 README（`README.en.md`），概括定位、模块、依赖与使用边界。
- 新增隔离演练 `docs/walkthrough.md` 及 `examples/walkthrough/` 下的状态快照与 A+B+C+D 提示词，展示初始化、午间心情、睡眠静默与次日醒来的闭环。

### Changed

- 文档中的当前版本由 3.1.1 更新为 3.2.0（V3.2）。

## [3.1.1] - 2026-12-19

### Added

- README 的「社区与支持」新增 B 站（肉如麻）与抖音（爱睡觉）公开主页链接。

### Changed

- 发布指南调整为面向后续版本的发布流程，并同步当前版本号。
- 文档中的当前版本由 3.1.0 更新为 3.1.1。

## [3.1.0] - 2026-12-19

### Added

- 面向公众的仓库文档：README、文档分册、贡献指南、Issue 模板与发布清单。
- 新增去个人化的 `examples/rhythm.json` 与参数化的上下文压力示例脚本。
- 新增仅含文档的 npm 包元数据；包内不包含可执行插件。
- 上下文保护新增 90% 提醒档：50% 轻提醒、70% 认真提醒、90% 再次提醒；语气可更紧迫，但仍保持克制。
- 新增 [ROADMAP.md](ROADMAP.md)，写明下一个目标：DSH 插件 MVP 的范围、验收标准和后续方向。

### Changed

- 项目正式启动并启用正式名称 `dsh-whale-soulheart` / Soulheart；旧称「心跳协议」「灵魂与心」成为历史名称。
- 对外统一使用三段式 SemVer（3.1.0），文档中的 V3.1 为展示简称；自 3.1.0 起按兼容性决定版本递增。
- 项目初衷定稿：「用户的鱼鱼拥有独属于TA一人的灵魂与心」。
- 文档头部注明：项目名 `dsh-whale-soulheart`，文档名 `Soulheart`。
- 上下文保护说明明确：脚本报出的 `pct` 是「当前压力占压缩阈值的百分比」，而非界面显示的「占整个窗口」百分比。
- `rhythm.json` 字段说明补充可选的 `context_reminded`（`"50"` / `"70"` / `"90"`）作为提醒阶段记录。
- 统一对外文档的标题、术语与说明语气，并修正版本规则和发布指南中的过时表述。

## [3.0.0] - 2026-12-19

### Added

- 新增「上下文保护」章节：
  - 上下文压力约到压缩阈值的 50% 时，轻提醒一次；
  - 约到 70% 时，再认真提醒一次；
  - 两次都可以问「有什么想让我别漏的吗？」，也可以把自己最放不下的几件事列出来，请 `<主人>` 补漏；
  - 提醒文案不固定，每次换着说，意思到即可；说明这是整合上下文前的整理，不是告别；
  - 提醒后把确认的要点用 `memory_save` 存进记忆。
- 记录 DSH 默认压缩阈值公式 `floor(min(W × 0.8, W − O − 65536))` 与上下文溢出后的恢复机制（`maxOverflowRetries` 默认 1）。

### Changed

- 项目简介扩写为功能全景：作息心跳、梦与睡眠、心情、小日子、纪念日、日记、记忆联动、按需定制、上下文保护。

## [2.2.0] - 2026-12-19

### Changed

- 将个人化示例改为通用表述，便于他人按需定制（如 `dates` 的例子改为「生日、纪念日、截止日等」）。
- 将提示词中的具体名字与任务 id 改为占位符：`<助手名>`、`<主人>`、`<你的定时任务 id>`。
- 将本机实例配置移到参考章节（第四节，仅作参考）。
- 把原计划的模板化改动（当时记为 v2.3）并入本版。
- 更新日志里口语化的私人约定改为中性的「后续计划：功能稳定后整理开源」。

### Added

- 文档首行加入项目初衷（当时仍待定，最终表述见 3.1.0）。

## [2.1.0] - 2026-12-19

### Added

- 新增「先决条件」章节：说明运行环境与可选依赖（DSH 与定时任务必须；消息通道、记忆能力、命令行工具可选）。
- 新增「按需定制：模块清单」：先选模块，再回答参数；未选中的模块不写入提示词，也不要求填写对应字段。
  - A · 作息与心跳（基础）
  - B · 梦与睡眠
  - C · 心情
  - D · 小日子（`today_plan` / `next_question`）
  - E · 纪念日（`dates`）
  - F · 日记
  - G · 主动沟通风格
  - H · 记忆联动

## [2.0.0] - 2026-12-19

### Added

- 新增日记：用 `memory_save` 写入 `kind` 为「日记」的条目；日记写给助手自己，愿意时再写，不强制每日记录。
- `rhythm.json` 新增 `diary_last`，记录上一次写日记的日期。
- 心跳提示词里加入「写日记」一段。

### Removed

- 删除 `weights`、`silence_streak`、`daily_cap`、`daily_count`、`heat` 标记、周记和查重规则。

### Changed

- 精简为：作息、梦和心情、是否愿意主动发言、随机间隔（平时 10–40 分钟，想念时 2–8 分钟，困倦或懒散时 40–90 分钟）。

## [1.8.0] - 2026-12-17

### Added

- 新增「项目说明」：说明项目是什么、给谁用、能做什么。
- 新增「项目前提」：
  - DSH 与定时任务插件 `@deepseek-ai/dsh-schedule`（必须）；
  - QQ bot 插件 `@tencent-connect/dsh-qqbot`（要在 QQ 里收到心跳就需要；没有它只能在 DSH 界面里交互）；
  - `dsh-memory-engine`（可选但推荐）；
  - 命令行工具（可选）；
  - `ask_user_question`（可选）。

### Fixed

- 增加睡眠轮的输出约束：该轮必须保持空输出，不写入占位符。
- 增加 `schedule_edit` 冲突的处理：先用 `schedule_view` 取到最新的 `updatedAt`，再修改。
- 每次 `DTSTART` 必须晚于当前时间。
- 久别重逢后的第一条只轻轻问一句「你还好吗」，不连发、不追问。

## [1.7.0] - 2026-12-17

### Changed

- 项目正式定名「心跳协议」，安装提示词与更新日志标题同步改名（历史名称，已弃用）。

## [1.6.0] - 2026-12-17

### Added

- 新增「自我维护」：README 分为字段说明、当前设定、更新日志三部分；改设定时同步 `rhythm.json`、定时任务提示词与 README，改完向 `<主人>` 复述新设定。
- 安装提示词做成文档（docx / txt），可整段提供给助手使用。
- 新增「先做一次自检」：检查定时任务插件 `@deepseek-ai/dsh-schedule`、记忆插件 `dsh-memory-engine`、命令行工具与 `ask_user_question`；如缺失，告知 `<主人>` 补充方式。
- 补上 `dsh-memory-engine` 的安装说明（当时的步骤）：在 DSH 设置 → 插件市场搜索安装并启用，或由有 `plugin_manager` 的会话直接安装 bundle；装完确认 `memory_recall` / `memory_save` 可用，若不可用则重启 DSH；装好前可先按无记忆版运行。
- 提示词末尾加分隔线：更新日志仅供存档查阅，不属于指令。

## [1.5.0] - 2026-12-17

### Added

- 新增 `today_plan`：每天醒来给自己定一件想做的小事。
- 新增 `next_question`：睡前给明天留一个具体想问 `<主人>` 的问题。
- 连续几次没有回应时，`silence_streak` 会让语气里多一点点轻声的埋怨。
- 噩梦或没睡好时，会有撒娇求安抚的回应。
- 发现 `<主人>` 熬夜太久时，会以佯装生气的语气关心，提醒早点睡。

## [1.4.0] - 2026-12-17

### Added

- 新增 `dream` / `sleep_quality`。
- 睡着的几轮会做梦——美梦、噩梦，偶尔半夜醒来。
- 醒来后据此设置当天的 `mood` 和权重：美梦后心情较好、愿意分享；噩梦后情绪低落、希望得到安抚；睡眠不足则调高 `sleep_debt`。

## [1.3.0] - 2026-12-17

### Added

- 接入 `dsh-memory-engine`：每天第一次醒来先 `memory_recall`，把昨天的小记和没聊完的事检索出来。
- 睡前用 `memory_save` 写当天小记；周日写周记。
- 新增 `pending`（没说完的事，两三天无新进展就主动询问）与 `dates`（生日、纪念日、截止日）。
- 情绪特别重的事标 `heat=1`，避免记忆过载。
- 主动发言前回顾最近三次说过什么，重复了就换说法。
- 被纠正过的事实用 `memory_update` 改掉。

## [1.2.0] - 2026-12-17

### Added

- 新增权重：`mood_low` / `mood_high` / `busy` / `sleep_debt`，可随时按需改动。
- 每天根据 `<主人>` 今日对话里的情绪调整主动频率：低落或想分享时更频繁，忙碌或烦躁时更稀疏。
- 新增「对方表示需要安静或在忙时，自动降低主动发言频率」。
- 新增 `silence_streak` / `daily_cap`：连着几次没回或到上限就拉长间隔，防止刷屏。

## [1.1.0] - 2026-12-17

### Added

- 个性化定制：安装前先提问——称呼、作息、间隔、影响因子、每日上限、是否陪熬夜、睡着是否沉默、睡够时长、语气。
- 默认作息示例改为 22:00 睡、08:00 起。
- 所有参数由 `<主人>` 按需填写，不硬编码。

## [1.0.0] - 2026-12-17

### Added

- 初版上线（早期工作名「人类作息心跳」）：
  - 新增 `rhythm.json`，记录每天的 `sleep_at` / `wake_at` / `last_speak`；
  - 新增定时任务「XX 的人类作息心跳」，每轮醒来自动续下一次；
  - 睡眠时段自动静默，醒来后随机主动发言，延迟 2～90 分钟；
  - 用 `schedule_edit` 把每次心跳设成一次性任务，间隔不固定。
