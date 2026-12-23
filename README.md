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

**Soulheart（`dsh-whale-soulheart`）是面向 DeepSeek Harness（DSH）的开源陪伴连续性插件框架。** 4.1.0 当前正式版提供共享同一协议的两种使用方式：**独立 Document Mode**（无需 DSH）与 **DSH 原生 Plugin Mode**。

**当前正式版本（2026-12-21 发布）：4.1.0** — [GitHub Release v4.1.0](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.1.0) · [npm `dsh-whale-soulheart@4.1.0`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.1.0) — 4.1 产品化正式版：让普通用户能够安装、初始化、客制化并持续使用 Soulheart；Document Mode 与 Plugin Mode 并行。详见 [CHANGELOG](CHANGELOG.md)。

**当前修复候选（未发布）：** **4.1.1** — 仅在 `fix/4.1.1-history-consistency` 分支，修复历史一致性与预览生命周期（SH-001/002/004/006）；尚未合并 main、未打 tag、未发布 npm。正式版仍为 4.1.0。

**当前 4.2.0 A1–A2 + A3 隔离验证开发候选（未公开发布）：** 仅在 `feature/4.2.0-a-routines` 分支。A1 提供纯作息计算与只读预览（`npm run a1:preview`）；A2 提供独立的 `a-routine.json` 配置、自然语言与 Dashboard 共享的预览/确认保存/重启读回/撤销，以及旧 rhythm.json 只读迁移预览（`npm run a2:demo`，见 [docs/4.2/4.2.0-a2-routine-config.md](docs/4.2/4.2.0-a2-routine-config.md)）。A3 的**隔离验证**现覆盖 anchor 自动周期、同周期稳定 ID 去重、host 权威签发 activation 与 config/ledger 身份/撤权墓碑（`npm run a3:isolated-demo`，见 [docs/4.2/4.2.0-a3-isolation.md](docs/4.2/4.2.0-a3-isolation.md)）；不调用真实 DSH schedule，不创建任务、不发消息。运行中的 DSH 0.3.0-rc.4 无可靠投递前 gate，**真实接入路径已停止**。保存作息不授予调度权限，心跳激活默认关闭；真实用户调度需另授权。

**上一文档同步版本（2026-12-21 发布）：4.0.5** — [GitHub Release v4.0.5](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.5) · [npm `dsh-whale-soulheart@4.0.5`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.5) — 文档同步补丁：更新 4.1 公开预告与版本说明；无运行时代码变化。

**上一 Windows CI 稳定性维护版本（2026-12-20 发布）：4.0.3** — [GitHub Release v4.0.3](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.3) · [npm `dsh-whale-soulheart@4.0.3`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.3) — 修复 Windows 下锁外 state-lock 路径解析与并发原子 rename 冲突造成的 EPERM，并补充回归测试；仅 Windows CI 稳定性维护，不含 4.1 新功能。

**功能基线（2026-12-19 发布的 4.0.0）：** [GitHub Release v4.0.0](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.0) · [npm `dsh-whale-soulheart@4.0.0`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.0) · [Final Release Gate 报告](docs/candidate-4.0.0-final-release-gate.md)

**上一维护补丁（4.0.2，2026-12-20）：** [GitHub Release v4.0.2](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.2) · [npm `dsh-whale-soulheart@4.0.2`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.2) — 修复 backup restore 验证失败后的回滚、missing-source 恢复、quarantine 并发保护与回读验证。更早版本见 [CHANGELOG](CHANGELOG.md)。

## v4.1 — 产品化（已发布）

> 状态：2026-12-21 正式发布；当前稳定版为 4.1.0。
> 以下说明 4.1.0 的公开范围与边界。

**4.1 的核心目标：让普通用户真正用上 Soulheart。**

4.0.x 已经建立了双模式架构、共享协议和数据安全基础。4.1 不再以「新协议」或「记忆生态扩展」为主叙事，而是把已有能力转化为普通用户可安装、可启动、可配置、可日常使用的产品体验。

**4.1 重点交付：**

- Document Mode 与 Plugin Mode 平行可用，各自具备真实用户流程
- 安装、首次启动、初始化降低技术门槛
- 支持通过自然语言向 Agent 表达偏好，经预览 → 授权 → 应用 → 验证 → 可撤销的流程完成配置
- Dashboard 展示真实状态，核心操作可用
- 数据查看、备份、恢复有明确路径，且不静默覆盖用户数据
- 只声明已验证范围，未验证能力不作已实现宣传

**关于记忆相关能力：**
原 4.2 的 Memory Core、Memory Bridge 及更广记忆生态扩张计划已取消（2026-12-23 晟恩确认）。H 的自主记忆与长期理解方向保留，但在 4.2 周期只做前期研究，不承诺功能交付。早期 Multi-Provider Memory Compatibility 相关材料只保留为历史参考。

详见 [Roadmap](ROADMAP.md)。

## 4.0.x 上一正式版本 — 双模式基础（4.0.0 首发，4.0.5 最后维护）

**上一正式版本为 4.0.5（2026-12-21 发布，文档同步补丁）；4.0.0（2026-12-19 发布）是功能基线。** 已测试兼容范围：**Windows + DSH 0.3.0-rc.4**（`engines.dsh` 精确限定）。其他 DSH 版本和其他平台未声明同等兼容。

**4.0.x 已实现（自 4.0.0 功能基线）：**

- **Document Mode（无需 DSH）：** 共享 Schema + JSON 文件 + 独立 Node CLI；支持 `read / init / set / import / export` 和独立验证。
- **DSH 原生插件模式：** Dashboard 的总览、数据源与模块页；可选已有文件、新建模板、导入、迁移预览与确认、备份列表与恢复；没有 `rhythm.json` 也可安装、启用并打开 Dashboard。
- **数据安全：** 共享 Schema 校验、revision 冲突检查、写入前备份、临时文件原子替换、写后回读验证；不静默覆盖，保留未知字段。
- **生命周期：** 真实 Electron 主窗口验证了原生文件选择器、禁用 → 重新启用、重启恢复；Windows 同机同 canonical 路径的协作写入者通过命名管道锁串行。
- 详细证据与边界：[Final Release Gate 报告](docs/candidate-4.0.0-final-release-gate.md) · [第6轮证据](docs/evidence/round-6-final-blockers/README.md) · [Document Mode](docs/document-mode.md)。

**4.0.x 未实现 / 必须保留的边界：**

- **Phase 0 仍为 0/4**；心跳管理仍只读（查询已有匹配任务），不创建、续期、暂停、修改或删除任务；已投递不代表 AI 已完成。
- **A–H 并非全部实现**（见下表）；没有完整记忆读写或注入、主动沟通或“全部模块已上线”。这些也不属于当前 4.1 的范围。
- **没有可执行的记忆运行时。** 4.0.x 没有可执行的 Memory Provider Interface、Adapter、自有 Memory Core 或记忆运行时；F/H 的旧 `dsh-memory-engine` 依赖声明已在 4.1.1 候选中移除，旧文档只作历史。H 的自主记忆方向保留，但原 4.2 记忆扩张计划已取消；4.2 周期只做前期研究，不承诺功能交付。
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
| H 记忆管理与长期理解 | 等待前期研究；不读、不写、不注入记忆；不依赖第三方记忆插件 |

完整事实见 [A–H 模块状态](docs/a-h-module-status.md)。[模块清单](docs/modules.md) 是早期文档协议草案；其中 `dsh-memory-engine` 的指定依赖属于旧规划，当前清单已在 4.1.1 候选中移除该依赖，旧文档只作历史，不能当作 4.0.x 运行时能力。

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

需要 DSH 0.3.0-rc.4（本版本仅在 Windows 实测）。通过 DSH 的插件管理安装已发布的 `dsh-whale-soulheart@4.0.3` 或对应 Release tarball；命令行形式类似 `dsh plugin --profile <profile> add dsh-whale-soulheart@4.0.3`，具体以所用 DSH 版本为准。启用后打开侧栏 **Soulheart → 数据源**，选择已有文件或明确创建/导入；没有 `rhythm.json` 也可启动。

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
| [Roadmap](ROADMAP.md) | 4.1 产品化方向、范围与当前状态 |
| [Soulheart Protocol](protocol/README.md) | 独立于插件的共享 Schema、模块定义与扩展规范 |
| [Document Mode](docs/document-mode.md) | 无需 DSH 的文件 + CLI 使用方式与边界 |
| [Soulheart 4.0 架构](docs/candidate-4.0-architecture.md) | 已发布 4.0.0 的双模式、兼容与迁移设计 |
| [A–H 模块状态](docs/a-h-module-status.md) | 哪些部分实现、哪些仅协议定义、哪些等待 Phase 0 |
| [Final Release Gate 报告](docs/candidate-4.0.0-final-release-gate.md) | 4.0.0 的审查、平台验证、Electron 复验与已知限制 |
| [第6轮证据](docs/evidence/round-6-final-blockers/README.md) | Linux/Windows CI 与 Electron 复验记录 |
| [更新日志](CHANGELOG.md) | 4.0.0–4.0.3 发布记录与 4.1 开发状态 |
| [参与贡献](CONTRIBUTING.md) | 问题反馈、文档修改与 Pull Request 流程 |
| [版本规则](docs/versioning.md) | Semantic Versioning 约定 |

旧版 3.x 文档协议指南（[modules](docs/modules.md)、[getting-started](docs/getting-started.md)、[heartbeat-prompt](docs/heartbeat-prompt.md)、[walkthrough](docs/walkthrough.md)）作为历史资料保留；它们描述的是早期手动文档方式，不代表 4.0.x 的插件功能，也不是 v4.1 的实现承诺。

## 版本

当前正式版是 **4.1.0**（2026-12-21 发布，4.1 产品化正式版）。功能基线为 2026-12-19 发布的 4.0.0；4.0.5 是上一文档同步版本，4.0.3 是上一 Windows CI 稳定性维护版本，4.0.2 是更早的备份恢复安全补丁。自 3.1.0 起遵循 [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html)，详见 [版本规则](docs/versioning.md)。

## 许可证

本项目采用 [MIT License](LICENSE)。Copyright (c) 2026 晟恩。

## 社区与支持

- 仓库主页：[github.com/Sleeping-EN/dsh-whale-soulheart](https://github.com/Sleeping-EN/dsh-whale-soulheart)
- 问题反馈：[GitHub Issues](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose)
- 使用交流：[GitHub Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions)
- npm：[dsh-whale-soulheart](https://www.npmjs.com/package/dsh-whale-soulheart)
- B 站：[肉如麻](https://space.bilibili.com/3546767008205600)
- 抖音：[爱睡觉](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)
