# 功能状态与边界（4.2.0）

> 对应 4.2.0 正式发布（2026-12-24；公开 latest 为 4.2.0）。本页区分**已实现**、**实验或研究原型**、**未来规划**，不把协议字段、UI 卡片或研究原型当成完整功能。主仓库依据：[A–H 模块状态](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/a-h-module-status.md)。

## 已实现（4.2.0）

- **A1 作息计算与只读预览**：时区、跨日、临时覆盖、DST/ambiguous 边界、预计下一次心跳与下一清醒边界；只读，不写入、不触发。
- **A2 独立作息配置**：`a-routine.json`、自然语言与 Dashboard 共享 preview → confirm save → readback/verify → undo；旧 `rhythm.json` 只读迁移预览；保存/撤销不授予持续授权。
- **A3/A4 正式内部心跳（可选、默认关闭）**：用户单独确认绑定会话/周期后，用 Host plugin 的 timer 产生内部节律事件；暂停/恢复/取消；授权版本、host/config/ledger 身份、周期去重；普通 0–5000ms 宽限、重启正延迟不补发、重启对账；配置修订/会话/账本/授权异常时阻止或暂停；旧账本不能恢复已撤销授权。内部事件不发消息、不唤醒 Agent、不调模型、不创建 DSH 原生 schedule 任务。
- **既有基础能力**：Document Mode（无需 DSH 的本地文件操作/备份恢复）、Plugin Mode 的 Dashboard 数据源/计划历史/受控写入等；4.1.1 的历史一致性等修复随 4.2.0 交付（4.1.1 未单独发布）。

## 实验性或研究原型（不随 4.2.0 作为可用功能）

- **H-0/H-1**：记忆管理与长期理解的独立研究原型；有独立原型证据，但不随 4.2.0 发布，不接真实记忆，也不是本版本功能承诺。研究方向保持既有决定，不因本版本改变。
- **H 的自主记忆**：本周期仅前期研究，不交付可用 Memory Core/Bridge；没有记忆读写、注入或长期记忆运行时。旧 `dsh-memory-engine` 依赖表述已在 4.1.1 修复线移除（`requiresMemory` 仅为旧清单兼容）。
- **A3 隔离/合成 harness 与 A4 live 验证工具**：用于开发与证据的隔离环境，不是用户可用功能；不要把 `simulated-sink` 计数当成消息送达。

## 未来规划（未实现、未启动）

- **4.3 规划**：后续独立阶段，尚未启动功能开发；C 心情是待定方向候选，不是 4.2.0 功能。不预先把 4.3 写成已实现。
- **G 主动沟通**：只有既有职责边界，A 心跳不代发主动消息；没有自动主动沟通上线。
- **C 心情、F 日记、H-2 等**：4.2.0 不新增；旧协议/Schema 字段存在不等于有自动记录、诊断、记忆联动或新模块能力。

## 权限与数据边界

- 写入/授权必须由用户明确确认；Agent 变更须 Host 审批。A 心跳单独确认并绑定会话/周期；取消先撤权再清 timer。
- 一份配置最多一条活动策略；配置变更会使旧授权暂停/需重新确认；Host 仍有授权但账本缺失时会显示需要处理，不能直接重新授权。
- 数据在本地：旧 `rhythm.json`、独立 `a-routine.json`、计划历史、heartbeat 账本与 Host context。不要发布真实作息/日记/会话内容。
- 4.2.0 只是 A 产品化与既有修复；没有修改 H 的方向、A–H 职责或 4.3 范围。

相关：[4.2.0 安装、升级与使用](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/4.2.0-Install-and-Use) · [A 作息与内部心跳](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/A-Routine-Heartbeat) · [4.2.0 Release Notes](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.2/4.2.0-release-notes.md)
