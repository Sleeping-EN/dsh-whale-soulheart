> 用户的鱼鱼拥有独属于TA一人的灵魂与心。

# Soulheart

简体中文 | [English](README.en.md)

> 让 AI 拥有属于自己的时间、记忆与心事。
>
> 让陪伴拥有连续性，让成长拥有记录，让自由不受平台限制。
>
> Soulheart is an open-source project exploring continuity for AI companions through time, memory, and everyday life.
>
> **代码负责可靠性，协议负责开放性，用户负责最终授权。**

**Soulheart（`dsh-whale-soulheart`）是面向 DeepSeek Harness（DSH）的开源陪伴连续性插件框架。** 4.0.3 当前正式版提供共享同一协议的两种使用方式：**独立 Document Mode**（无需 DSH）与 **DSH 原生 Plugin Mode**。

**当前正式版本（2026-12-20 发布）：4.0.3** — [GitHub Release v4.0.3](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.3) · [npm `dsh-whale-soulheart@4.0.3`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.3) — 修复 Windows 下锁外 state-lock 路径解析与并发原子 rename 冲突造成的 EPERM，并补充回归测试；仅 Windows CI 稳定性维护，不含 4.1 新功能。详见 [CHANGELOG](CHANGELOG.md)。

**功能基线（2026-12-19 发布的 4.0.0）：** [GitHub Release v4.0.0](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.0) · [npm `dsh-whale-soulheart@4.0.0`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.0) · [Final Release Gate 报告](docs/candidate-4.0.0-final-release-gate.md)

**上一维护补丁（4.0.2，2026-12-20）：** [GitHub Release v4.0.2](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.2) · [npm `dsh-whale-soulheart@4.0.2`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.2) — 修复 backup restore 验证失败后的回滚、missing-source 恢复、quarantine 并发保护与回读验证。更早版本见 [CHANGELOG](CHANGELOG.md)。

## v4.1 开发中 — 产品化与零门槛体验

> **状态：4.1.0 候选包 4.1.0-rc.4 已在本机构建，尚未发布、未打 tag。** 当前正式稳定版本仍是 4.0.3。4.1 的主线是让普通用户真正用上 Soulheart，而不是继续扩展协议或记忆生态清单。

路线已确认：**4.1.0** 让普通用户真正安装、初始化、客制化并持续使用 Soulheart；**4.1.x** 持续降低零基础使用门槛（引导、交互、错误提示、恢复体验）；**4.2.0** 再推进更广泛的记忆能力、Memory Bridge 与跨 Agent/跨环境协作。Memory Core / Memory Bridge 属于 4.2.0 方向，不是 4.1.0 的发行前置。

4.1 聚焦于把现有能力整合成普通用户能使用的产品：
- 环境检查、安装与首次启动引导，识别已有数据并安全初始化；
- Agent 在用户授权下协助自然语言客制化，遵循 understand → preview → authorization → apply → verify → undo；
- Dashboard 的日常使用、模块/暂停/恢复与清晰的数据管理；
- 普通用户能理解的错误反馈、恢复路径与真实状态展示；
- Document Mode 与 Plugin Mode 平行可用，不把 Document Mode 降为开发者附件。

**4.2（方向，尚未实现）：** 更完整的 Soulheart 记忆能力、Memory Bridge、连接既有记忆环境、更广泛的跨 Agent/跨环境协作与记忆生态。这里只保留高层次方向，不承诺具体实现或时间。

> 早期的 **Multi-Provider Memory Compatibility** 设计稿仍保留在 [历史 4.1 设计材料](docs/v4.1-memory-analysis.md) 中，现作为 4.2 方向的输入，不是当前 4.1 的公开主定位或承诺。当前 4.1 开发任务以仓库 `docs/4.1/` 与 4.1 总任务书为准。 当前实现/验证范围见 [4.1 实现状态快照](docs/4.1/4.1-implementation-status.md)。

## 4.0.x 当前正式版本 — 双模式基础（4.0.0 首发，4.0.3 当前维护）

**当前正式版本为 4.0.3（2026-12-20 发布）；4.0.0（2026-12-19 发布）是功能基线。** 已测试兼容范围：**Windows + DSH 0.3.0-rc.4**（`engines.dsh` 精确限定）。其他 DSH 版本和其他平台未声明同等兼容。

**4.0.x 已实现（自 4.0.0 功能基线）：**

- **Document Mode（无需 DSH）：** 共享 Schema + JSON 文件 + 独立 Node CLI；支持 `read / init / set / import / export` 和独立验证。
- **DSH 原生插件模式：** Dashboard 的总览、数据源与模块页；可选已有文件、新建模板、导入、迁移预览与确认、备份列表与恢复；没有 `rhythm.json` 也可安装、启用并打开 Dashboard。
- **数据安全：** 共享 Schema 校验、revision 冲突检查、写入前备份、临时文件原子替换、写后回读验证；不静默覆盖，保留未知字段。
- **生命周期：** 真实 Electron 主窗口验证了原生文件选择器、禁用 → 重新启用、重启恢复；Windows 同机同 canonical 路径的协作写入者通过命名管道锁串行。
- 详细证据与边界：[Final Release Gate 报告](docs/candidate-4.0.0-final-release-gate.md) · [第6轮证据](docs/evidence/round-6-final-blockers/README.md) · [Document Mode](docs/document-mode.md)。

**4.0.x 未实现 / 必须保留的边界：**

- **Phase 0 仍为 0/4**；心跳管理仍只读（查询已有匹配任务），不创建、续期、暂停、修改或删除任务；已投递不代表 AI 已完成。
- **A–H 并非全部实现**（见下表）；没有完整记忆读写或注入、主动沟通或“全部模块已上线”。v4.1 也不自动承诺这些。
- **没有 v4.1 memory 实现。** 4.0.x 没有可执行的 Memory Provider Interface、Adapter、自有 Memory Core 或记忆运行时；`dsh-memory-engine` 只出现在 F/H 协议依赖声明与旧文档提示中。v4.1 方向见上；其他 provider 仍需逐步适配。
- 并发/安全边界：Windows 命名管道仅协调同机、同 canonical 实际路径的 Soulheart 写入者；非 Windows 只有进程内队列；硬链接、UNC/跨机器仍不支持；Windows symlink 未实测；外部不取锁编辑仍有检查 → rename 的 TOCTOU 窗口。RPC 仍在 DSH owner Connection 边界内，不是独立 Agent/Session 隔离；`confirm:true` 不是身份认证。详见 [并发写入与 RPC 边界](docs/candidate-4.0-write-and-rpc-boundary.md)。

## A–H 模块当前状态（4.0.x）

| 模块 | 4.0.x 实际状态 |
| --- | --- |
| A 作息与心跳 | 部分实现：只读状态与既有心跳任务查询；不管理、续期任务 |
| B 梦与睡眠 | 仅协议字段与只读展示；无生成或后台写入 |
| C 心情 | 仅协议字段与只读展示；用户可通过 Document Mode 手动改数据 |
| D 小日子 | 仅协议字段；无计划执行或提醒 |
| E 纪念日 | 仅协议字段；无提醒或调度 |
| F 日记 | 仅协议字段；等待 Phase 0；未接入记忆 |
| G 主动沟通 | 仅文档协议；无调度或 Agent 注入 |
| H 记忆联动 | 等待 Phase 0；不读、不写、不注入记忆；v4.1 自有 Memory Core 与 Provider 兼容是未实现规划 |

完整事实见 [A–H 模块状态](docs/a-h-module-status.md)。[模块清单](docs/modules.md) 是早期文档协议草案；其中 `dsh-memory-engine` 的指定依赖属于旧规划，需与 v4.1“多 Provider + Soulheart 自有记忆”的方向统一，不能当作 4.0.x 运行时能力。

## 快速开始

### Document Mode（无需 DSH）

需要 Node.js ≥22。以下 `read` 只读并校验，`init` 仅在目标不存在时创建：

```powershell
node scripts/document-mode.mjs read .\rhythm.json
node scripts/document-mode.mjs init .\new-state.json
node scripts/document-mode.mjs set .\rhythm.json mood "今天很好"
```

完整的 `import / export`、备份、未知字段与锁边界见 [Document Mode](docs/document-mode.md)。**不要提交自己的 `rhythm.json`；修改前先备份。**

4.1 开发分支新增了不用敲命令的 **Document Mode 图形入口**：Windows 双击 [Start-Document-Mode.cmd](Start-Document-Mode.cmd) 会打开本机浏览器界面（默认路径 `%USERPROFILE%\Documents\Soulheart\rhythm.json`；把已有文件拖到 `.cmd` 可指定文件），可查看状态、安全默认初始化、预览后才保存的字段编辑、备份恢复，并可在目标不存在时导入已有 JSON 或导出当前 JSON。仍只在本机运行、不依赖 DSH。用法与边界见 [Document Mode](docs/document-mode.md)。

### Plugin Mode（DSH 原生）

需要 DSH 0.3.0-rc.4（本版本仅在 Windows 实测）。通过 DSH 的插件管理安装已发布的 `dsh-whale-soulheart@4.0.3` 或对应 Release tarball；命令行形式类似 `dsh plugin --profile <profile> add dsh-whale-soulheart@4.0.3`，具体以所用 DSH 版本为准。启用后打开侧栏 **Soulheart → 数据源**，选择已有文件或明确创建/导入；没有 `rhythm.json` 也可启动。

4.1 开发分支已验证 Agent 安装入口：直接对 Agent 说“请帮我安装并启用 Soulheart，先检查当前环境并说明将安装什么，我确认后再安装并验证真的可用”。Agent 使用 DSH 内置 `plugin_manager`（每次操作需当次审批），安装后实际调用 `soulheart_readiness`，不能只以命令成功报完成。步骤、干净环境试点结果和限制见 [4.1 Agent 安装与启用流程](docs/4.1/4.1-agent-installation.md)。**该试点使用本地开发目录；npm 上没有 4.1.0。**

如果 Agent 的修改被自动拒绝，请检查当前 DSH 会话的审批策略：设为“从不询问”时修改不会执行。请在允许逐次确认的会话中使用自然语言修改，或到 Soulheart 界面明确确认应用；写入前仍会先给预览或请求授权。

## 项目简介

Soulheart 是面向 DeepSeek Harness（DSH）的开源陪伴连续性插件框架。它希望通过时间、日常、记忆与陪伴，让连续性有可记录、可检查的基础。4.0.x 已交付的是双模式与数据安全基础，不是完整的 A–H 运行系统，也不宣称 AI 拥有意识或人类情感。

**项目署名**

- **晟恩** — Project Planner
- **大肥鱼（DeepSeek Harness）** — Co-creator & Frontend Developer
- **Lumen（OpenAI）** — AI Technical Reviewer & Architecture Advisor

大肥鱼的非正式荣誉头衔：**Keeper of the Rice Bowl, Chief Whale Officer**（饭碗守护者 · 首席鲸鱼官）。

Soulheart 由晟恩与大肥鱼（DeepSeek Harness）共同构思和开发。署名来源：[Credits / 作者与致谢](docs/credits.md)。

## 文档导航

| 文档 | 内容 |
| --- | --- |
| [文档导航](docs/README.md) | 全部文档的入口 |
| [Roadmap](ROADMAP.md) | 4.1 产品化当前方向；早期 4.2 多 Provider 研究稿保留并明确标注为历史输入 |
| [4.1 现状与接口分析](docs/v4.1-memory-analysis.md) | 4.0.0 记忆代码审计、dsh-memory-engine@1.0.0 接口与全部依赖点 |
| [v4.1 Adapter Architecture](docs/v4.1-adapter-architecture.md) | Soulheart Memory Core、Provider Interface、Adapter 与多 Provider 共存（未实现） |
| [v4.1 接口与版本兼容](docs/v4.1-interface-contract.md) | 操作/能力状态、副作用、错误、版本握手与 dsh-memory-engine 映射（提议） |
| [v4.1 权限与数据安全](docs/v4.1-permission-security.md) | 五类权限、风险表、外部插件自动化与绕过边界（分析） |
| [v4.1 测试与实施阶段](docs/v4.1-testing-plan.md) | 假 Provider、自有 Core、首个 Adapter 与后续阶段测试建议 |
| [v4.1 作者自审](docs/v4.1-self-review.md) | 自审结论、关键事实纠正、风险与未验证边界（非独立审查） |
| [v4.1 Open Questions](docs/v4.1-open-questions.md) | 实现前必须决定的技术问题（未决） |
| [Soulheart Protocol](protocol/README.md) | 独立于插件的共享 Schema、模块定义与扩展规范 |
| [Document Mode](docs/document-mode.md) | 无需 DSH 的文件 + CLI 使用方式与边界 |
| [Soulheart 4.0 架构](docs/candidate-4.0-architecture.md) | 已发布 4.0.0 的双模式、兼容与迁移设计 |
| [A–H 模块状态](docs/a-h-module-status.md) | 哪些部分实现、哪些仅协议定义、哪些等待 Phase 0 |
| [Final Release Gate 报告](docs/candidate-4.0.0-final-release-gate.md) | 4.0.0 的审查、平台验证、Electron 复验与已知限制 |
| [第6轮证据](docs/evidence/round-6-final-blockers/README.md) | Linux/Windows CI 与 Electron 复验记录 |
| [更新日志](CHANGELOG.md) | 4.0.0–4.0.3 发布记录与 4.1 预发布规划 |
| [参与贡献](CONTRIBUTING.md) | 问题反馈、文档修改与 Pull Request 流程 |
| [版本规则](docs/versioning.md) | Semantic Versioning 约定 |

旧版 3.x 文档协议指南（[modules](docs/modules.md)、[getting-started](docs/getting-started.md)、[heartbeat-prompt](docs/heartbeat-prompt.md)、[walkthrough](docs/walkthrough.md)）作为历史资料保留；它们描述的是早期手动文档方式，不代表 4.0.x 的插件功能，也不是 v4.1 的实现承诺。

## 版本

当前正式稳定版本是 **4.0.3**（2026-12-20 正式发布的维护版本；修复 Windows 下锁外 state-lock 路径解析与并发原子 rename 冲突造成的 EPERM，并补充回归测试）。功能基线为 2026-12-19 正式发布的 4.0.0；4.0.2 是上一备份恢复安全补丁。4.1 在 `feature/4.1-productization` 上有未发布的候选包 **4.1.0-rc.4**（已有可运行代码和测试；**没有 tag、npm 发布或正式 Release**）；已验证范围与未完成项见 [4.1 实现状态快照](docs/4.1/4.1-implementation-status.md)。自 3.1.0 起遵循 [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html)，详见 [版本规则](docs/versioning.md)。

## 许可证

本项目采用 [MIT License](LICENSE)。Copyright (c) 2026 晟恩。

## 社区与支持

- 仓库主页：[github.com/Sleeping-EN/dsh-whale-soulheart](https://github.com/Sleeping-EN/dsh-whale-soulheart)
- 问题反馈：[GitHub Issues](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose)
- 使用交流：[GitHub Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions)
- npm：[dsh-whale-soulheart](https://www.npmjs.com/package/dsh-whale-soulheart)
- B 站：[肉如麻](https://space.bilibili.com/3546767008205600)
- 抖音：[爱睡觉](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)
