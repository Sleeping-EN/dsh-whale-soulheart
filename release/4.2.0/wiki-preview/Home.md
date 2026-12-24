> 用户的鱼鱼拥有独属于TA一人的灵魂与心。

# Soulheart Wiki

Soulheart（`dsh-whale-soulheart`）是面向 **DeepSeek Harness（DSH）** 中 AI 的陪伴与成长框架：用一组**可选模块**，把作息、心情、梦、纪念日、日记、记忆和上下文保护放进日常相处里。

> 我们不要求你先相信 AI 拥有真正的情感。Soulheart 是一套可观察、可调整、可复现的连续性实践。

## 当前状态

- **公开最新正式版：4.2.0**（2026-12-24）— [GitHub Release](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.2.0) · [npm](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.2.0)。当前 npm `latest` 为 4.2.0。
- 上一正式版 4.1.0（2026-12-21）。**4.1.1 未单独发布**；历史一致性等修复随 4.2.0 一并交付。
- 4.2.0 页面已更新为正式发布状态；细节以主仓库的 [4.2.0 Release Notes](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.2/4.2.0-release-notes.md) 和 [用户指南](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.2/4.2.0-user-guide.md) 为准。

### 4.2.0 速览

- **A 独立作息配置**：在“作息”页或对话里预览时区、跨日睡眠/清醒窗口、临时覆盖与预计下一次心跳；确认后才保存 `a-routine.json`，不修改旧 `rhythm.json`。
- **可选 A 内部心跳（默认关闭）**：用户单独确认并绑定宿主会话/周期后，才用 DSH Host timer 产生内部节律事件；可暂停/恢复/取消。它不发消息、不唤醒 Agent、不调用模型、不创建原生 DSH schedule 任务。
- 详细安装、升级、回退与边界：[4.2.0 安装、升级与使用](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/4.2.0-Install-and-Use) · [A 作息与内部心跳](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/A-Routine-Heartbeat) · [功能状态与边界](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/Scope-and-Status)。

## 从这里开始

- [项目 README](https://github.com/Sleeping-EN/dsh-whale-soulheart) —— 项目是什么、模块概览与快速开始
- [4.2.0 安装、升级与使用](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/4.2.0-Install-and-Use) —— 安装、从 4.1.0 升级、数据位置与回退
- [A 作息与内部心跳用户指南](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/A-Routine-Heartbeat) —— 配置、预览、单独授权、静默时间、暂停/恢复/取消与故障处理
- [功能状态与边界](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/Scope-and-Status) —— 已实现、实验性/研究、未来规划
- [README 的 4.2.0 Release Notes](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.2/4.2.0-release-notes.md)
- [开始使用（历史文档）](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/getting-started.md) · [一天闭环演练](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/walkthrough.md) · [路线图](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/ROADMAP.md)
- [模块清单](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/modules.md) · [English README](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/README.en.md)

## 常见问题与设计说明

- [FAQ](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/FAQ) —— 是不是只是提示词？AI 真有情绪吗？为什么还要做梦？
- [设计手记](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/Design-notes) —— 为什么模块可选、为什么使用状态文件、上下文保护的口径
- [Credits 作者与致谢](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/Credits)
- [Release Readiness（4.0.0 历史记录）](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/candidate-4.0.0-final-release-gate.md)

## 历史版本说明（保留）

- 4.0.5（2026-12-21）是当时的文档同步补丁，更新了 4.1 预告与版本说明，无运行时代码变化。
- 4.0.3 是 4.0.x 的 Windows CI 稳定性维护版本（修复 Windows 下锁外 state-lock 路径解析与并发原子 rename 冲突造成的 EPERM，并补充回归测试）。其功能边界沿用 4.0.2/4.0.0；见 [4.0.2 已知限制](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/maintenance/4.0.2-known-limitations.md) 与 [Final Release Gate 报告](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/candidate-4.0.0-final-release-gate.md)。
- 更早的 3.x 文档协议与 4.0.x 发布记录保留在[主仓库文档](https://github.com/Sleeping-EN/dsh-whale-soulheart/tree/main/docs)与 [CHANGELOG](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/CHANGELOG.md)。历史原文不再代表 4.2.0 的功能。

## Wiki 收录范围

FAQ、设计手记与经过验证的实践记录。核心说明、版本规则和发布流程仍以仓库文档为准；若 Wiki 与主仓库或某个已发布版本不一致，以主仓库的对应版本为准。

反馈与交流：[Issues](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose) · [Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions)
