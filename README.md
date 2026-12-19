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

**Soulheart（`dsh-whale-soulheart`）是面向 DeepSeek Harness（DSH）的开源陪伴连续性插件框架。** 4.0.0 正式版提供共享同一协议的两种使用方式：**独立 Document Mode**（无需 DSH）与 **DSH 原生 Plugin Mode**。

**正式发布（2026-12-19）：** [GitHub Release v4.0.0](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.0) · [npm `dsh-whale-soulheart@4.0.0`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.0) · [Final Release Gate 报告](docs/candidate-4.0.0-final-release-gate.md)

## v4.1 预发布公告 — Universal Memory Compatibility

> **状态：预发布规划 / 研究阶段，尚未实现、尚未发布，也没有 v4.1 包或标签。** 以下方向和原则不构成已交付能力，也不构成“兼容所有记忆插件”的承诺。当前正式版仍是 4.0.0。

v4.1 的方向是**通用记忆兼容与可扩展适配器架构**：每个 Agent 可以有自己的记忆系统；Soulheart 不应强迫用户安装、更换或采用某个特定记忆插件，而应能与不同记忆架构共存，并保留用户所有权、现有配置与显式许可。

- **可选与独立：** 不要求特定记忆插件，不依赖单一 memory provider；Document Mode 继续独立可用；adapter 缺失、不可用或不支持时应优雅降级。
- **适配器边界：** `Adapter Interface` 负责能力发现、兼容性报告与权限边界；provider 具体实现留在独立 adapter 中，不进入共享协议或强制核心。
- **用户授权：** 读取、创建、更新、删除、注入上下文 **分别授权**；连接 adapter 不等于默认拥有任何记忆权限。
- **保留现有数据：** 不要求用户清空或替换已有记忆；不静默迁移、覆盖、同步或删除外部记忆数据；Soulheart 数据与外部记忆数据可区分，任何迁移/同步都必须显式且可恢复。
- **非目标：** 不承诺 “兼容所有现有记忆插件”、全 Agent 自动同步、自动导入/注入/删除或跨 Agent 身份同步。兼容性必须**逐个 provider 演示**。

**v4.1 规划文档：** [Roadmap](ROADMAP.md) · [适配器架构提议稿](docs/v4.1-adapter-architecture.md) · [未决技术问题](docs/v4.1-open-questions.md)

## 4.0.0 正式发布 — 双模式基础

**状态：已发布（2026-12-19）。** 已测试兼容范围：**Windows + DSH 0.3.0-rc.4**（`engines.dsh` 精确限定）。其他 DSH 版本和其他平台未声明同等兼容。

**4.0.0 已实现：**

- **Document Mode（无需 DSH）：** 共享 Schema + JSON 文件 + 独立 Node CLI；支持 `read / init / set / import / export` 和独立验证。
- **DSH 原生插件模式：** Dashboard 的总览、数据源与模块页；可选已有文件、新建模板、导入、迁移预览与确认、备份列表与恢复；没有 `rhythm.json` 也可安装、启用并打开 Dashboard。
- **数据安全：** 共享 Schema 校验、revision 冲突检查、写入前备份、临时文件原子替换、写后回读验证；不静默覆盖，保留未知字段。
- **生命周期：** 真实 Electron 主窗口验证了原生文件选择器、禁用 → 重新启用、重启恢复；Windows 同机同 canonical 路径的协作写入者通过命名管道锁串行。
- 详细证据与边界：[Final Release Gate 报告](docs/candidate-4.0.0-final-release-gate.md) · [第6轮证据](docs/evidence/round-6-final-blockers/README.md) · [Document Mode](docs/document-mode.md)。

**4.0.0 未实现 / 必须保留的边界：**

- **Phase 0 仍为 0/4**；心跳管理仍只读（查询已有匹配任务），不创建、续期、暂停、修改或删除任务；已投递不代表 AI 已完成。
- **A–H 并非全部实现**（见下表）；没有完整记忆读写或注入、主动沟通或“全部模块已上线”。v4.1 也不自动承诺这些。
- **没有 v4.1 adapter。** 4.0.0 不依赖 `dsh-memory-engine`；旧 F/H 文档草案曾把它写成指定依赖，那是历史草案，不代表 v4.1 的 provider-agnostic 方向。
- 并发/安全边界：Windows 命名管道仅协调同机、同 canonical 实际路径的 Soulheart 写入者；非 Windows 只有进程内队列；硬链接、UNC/跨机器仍不支持；Windows symlink 未实测；外部不取锁编辑仍有检查 → rename 的 TOCTOU 窗口。RPC 仍在 DSH owner Connection 边界内，不是独立 Agent/Session 隔离；`confirm:true` 不是身份认证。详见 [并发写入与 RPC 边界](docs/candidate-4.0-write-and-rpc-boundary.md)。

## A–H 模块当前状态（4.0.0）

| 模块 | 4.0.0 实际状态 |
| --- | --- |
| A 作息与心跳 | 部分实现：只读状态与既有心跳任务查询；不管理、续期任务 |
| B 梦与睡眠 | 仅协议字段与只读展示；无生成或后台写入 |
| C 心情 | 仅协议字段与只读展示；用户可通过 Document Mode 手动改数据 |
| D 小日子 | 仅协议字段；无计划执行或提醒 |
| E 纪念日 | 仅协议字段；无提醒或调度 |
| F 日记 | 仅协议字段；等待 Phase 0；未接入记忆 |
| G 主动沟通 | 仅文档协议；无调度或 Agent 注入 |
| H 记忆联动 | 等待 Phase 0；不读、不写、不注入记忆；v4.1 adapter 是未实现规划 |

完整事实见 [A–H 模块状态](docs/a-h-module-status.md)。[模块清单](docs/modules.md) 是早期文档协议草案；其中 `dsh-memory-engine` 的指定依赖属于旧规划，需与 v4.1 provider-agnostic 方向统一，不能当作 4.0.0 运行时能力。

## 快速开始

### Document Mode（无需 DSH）

需要 Node.js ≥22。以下 `read` 只读并校验，`init` 仅在目标不存在时创建：

```powershell
node scripts/document-mode.mjs read .\rhythm.json
node scripts/document-mode.mjs init .\new-state.json
node scripts/document-mode.mjs set .\rhythm.json mood "今天很好"
```

完整的 `import / export`、备份、未知字段与锁边界见 [Document Mode](docs/document-mode.md)。**不要提交自己的 `rhythm.json`；修改前先备份。**

### Plugin Mode（DSH 原生）

需要 DSH 0.3.0-rc.4（本版本仅在 Windows 实测）。通过 DSH 的插件管理安装已发布的 `dsh-whale-soulheart@4.0.0` 或 Release tarball；命令行形式类似 `dsh plugin --profile <profile> add dsh-whale-soulheart@4.0.0`，具体以所用 DSH 版本为准。启用后打开侧栏 **Soulheart → 数据源**，选择已有文件或明确创建/导入；没有 `rhythm.json` 也可启动。

## 项目简介

Soulheart 是面向 DeepSeek Harness（DSH）的开源陪伴连续性插件框架。它希望通过时间、日常、记忆与陪伴，让连续性有可记录、可检查的基础。4.0.0 已交付的是双模式与数据安全基础，不是完整的 A–H 运行系统，也不宣称 AI 拥有意识或人类情感。

**项目署名**

- **晟恩** — Project Planner
- **大肥鱼（DeepSeek Harness）** — Co-creator & Frontend Developer
- **Lumen（OpenAI）** — AI Technical Reviewer & Architecture Advisor（不列为代码提交者）

大肥鱼的非正式荣誉头衔：**Keeper of the Rice Bowl, Chief Whale Officer**（饭碗守护者 · 首席鲸鱼官）。

Soulheart 由晟恩与大肥鱼（DeepSeek Harness）共同构思和开发。署名来源：[Credits / 作者与致谢](docs/credits.md)。

## 文档导航

| 文档 | 内容 |
| --- | --- |
| [文档导航](docs/README.md) | 全部文档的入口 |
| [v4.1 Roadmap](ROADMAP.md) | Universal Memory Compatibility 的预发布方向、目标、非目标与阶段门禁 |
| [v4.1 Adapter Architecture](docs/v4.1-adapter-architecture.md) | 提议的 adapter 分层、能力发现、权限与数据所有权概览（未实现） |
| [v4.1 Open Questions](docs/v4.1-open-questions.md) | 实现前必须决定的技术问题（未决） |
| [Soulheart Protocol](protocol/README.md) | 独立于插件的共享 Schema、模块定义与扩展规范 |
| [Document Mode](docs/document-mode.md) | 无需 DSH 的文件 + CLI 使用方式与边界 |
| [Soulheart 4.0 架构](docs/candidate-4.0-architecture.md) | 已发布 4.0.0 的双模式、兼容与迁移设计 |
| [A–H 模块状态](docs/a-h-module-status.md) | 哪些部分实现、哪些仅协议定义、哪些等待 Phase 0 |
| [Final Release Gate 报告](docs/candidate-4.0.0-final-release-gate.md) | 4.0.0 的审查、平台验证、Electron 复验与已知限制 |
| [第6轮证据](docs/evidence/round-6-final-blockers/README.md) | Linux/Windows CI 与 Electron 复验记录 |
| [更新日志](CHANGELOG.md) | 4.0.0 发布记录与 4.1 预发布规划 |
| [参与贡献](CONTRIBUTING.md) | 问题反馈、文档修改与 Pull Request 流程 |
| [版本规则](docs/versioning.md) | Semantic Versioning 约定 |

旧版 3.x 文档协议指南（[modules](docs/modules.md)、[getting-started](docs/getting-started.md)、[heartbeat-prompt](docs/heartbeat-prompt.md)、[walkthrough](docs/walkthrough.md)）作为历史资料保留；它们描述的是早期手动文档方式，不代表 4.0.0 的插件功能，也不是 v4.1 的实现承诺。

## 版本

当前版本 **4.0.0**（2026-12-19 正式发布）。v4.1 目前只有预发布规划，没有代码实现、包或标签。自 3.1.0 起遵循 [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html)，详见 [版本规则](docs/versioning.md)。

## 许可证

本项目采用 [MIT License](LICENSE)。Copyright (c) 2026 晟恩。

## 社区与支持

- 仓库主页：[github.com/Sleeping-EN/dsh-whale-soulheart](https://github.com/Sleeping-EN/dsh-whale-soulheart)
- 问题反馈：[GitHub Issues](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose)
- 使用交流：[GitHub Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions)
- npm：[dsh-whale-soulheart](https://www.npmjs.com/package/dsh-whale-soulheart)
- B 站：[肉如麻](https://space.bilibili.com/3546767008205600)
- 抖音：[爱睡觉](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)
