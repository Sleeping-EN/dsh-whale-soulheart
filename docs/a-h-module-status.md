# Soulheart 4.0.0 A–H 模块状态

日期：2026-12-19。4.0.0 已正式发布。本表只描述 4.0.0 的**实际**状态，不把 Schema、文档、UI 字段卡片或模块目录当作完整业务功能。v4.1 预期方向不改变下表，也没有批准任何新的模块实现。

| 模块 | 状态 | 实际范围与剩余工作 |
| --- | --- | --- |
| **A. 作息与心跳** | **部分实现** | 实际读取并校验 `rhythm.json` 的 `date` / `sleep_at` / `wake_at` / `last_speak`；Dashboard 展示；宿主已有心跳任务只读查询（要求协议签名）。**未实现**创建、续期、暂停、删除、自动安排心跳；Phase 0 仍 0/4。 |
| **B. 梦与睡眠** | **仅协议定义** | `dream` / `sleep_quality` 字段在共享 Schema 中并可作为用户数据只读展示；没有做梦、自动记录睡眠质量或后台生成。 |
| **C. 心情** | **仅协议定义** | `mood` 字段只读展示/校验；用户可在 Document Mode 用普通 JSON 或 `document-mode.mjs set` 自主写入。没有自动情绪变化、跨天延续逻辑或后台写入。 |
| **D. 小日子与日常计划** | **仅协议定义** | `today_plan` / `next_question` / `pending` 字段属于共享 Schema；没有日常计划执行、提醒或自动安排。 |
| **E. 纪念日** | **仅协议定义** | `dates` 列表经 Schema 校验作为用户数据，可在 Dashboard 显示只读概览；没有提醒、调度或自动更新。 |
| **F. 日记** | **仅协议定义；等待 Phase 0** | 只有 `diary_last` 字段/记忆协议说明；没有写入日记、读取记忆或自动生成。 |
| **G. 主动沟通** | **仅协议定义；等待 Phase 0** | 主动沟通风格与提醒在文档中；没有自动主动发言、调度或全局 Agent 注入。 |
| **H. 记忆联动** | **等待 Phase 0** | 不读取、不写入、不注入记忆，不访问私有 Session。旧 F/H 草案曾把 `dsh-memory-engine` 写成未来依赖；4.0.0 未实现。v4.1 方向是多 Provider adapter 与 Soulheart 自有 Memory Core（规划中、未实现）。 |

## 约束

- 所有 4.0.0 的写入均由用户在 Dashboard 数据源页或独立 Document Mode CLI 明确操作；没有 Agent 工具或定时器。
- `protocol/modules.json` 全部声明的 `state` 仍为 `documented`，`permissions.writeFields` 与 `hostCapabilities` 均为空；插件只读取该清单作定义展示。
- 只有 Phase 0 的身份/归属、Session 隔离、宿主任务生命周期、重试幂等全部通过后，才可能讨论开放自动心跳或记忆；本候选未改变这些门槛。
