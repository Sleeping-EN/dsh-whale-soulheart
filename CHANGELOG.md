# Changelog

本项目的所有重要变更都记录在这里。格式遵循 [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/)，版本号遵循 [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html)。

> 本页保留当前正式版 **4.4.1** 与上一正式版 **4.4.0**。**4.3.1 及更早的完整历史全文**见 [历史 CHANGELOG](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/CHANGELOG-archive-4.3.1-and-earlier.md)（仅仓库，需联网）；仓库内副本为 `CHANGELOG-archive-4.3.1-and-earlier.md`。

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
