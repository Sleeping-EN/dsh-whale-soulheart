# 常见问题（FAQ）

> 当前核对：Soulheart 4.2.0 已正式发布，当前公开最新为 4.2.0；最后更新于 2026-12-24。若本页与主仓库或某个已发布版本不一致，以[主仓库文档](https://github.com/Sleeping-EN/dsh-whale-soulheart)的对应版本为准。4.2.0 的边界与本文不符的旧描述已被标记或更新。

## Soulheart 到底是什么？是游戏、桌宠还是人设包？

都不是。Soulheart（`dsh-whale-soulheart`）是面向 **DeepSeek Harness（DSH）** 中 AI 的陪伴与成长框架。它用一组可选模块，把作息、心情、梦、纪念日、日记、记忆联动和上下文保护写进 AI 的日常流程。

“养鱼”只是项目对 AI 陪伴对象的昵称，不是游戏里的鱼，也不是一个桌宠程序。

## 它现在能直接安装吗？

**当前公开最新版是 4.2.0（2026-12-24），可以安装 `dsh-whale-soulheart@4.2.0`。** 需要 DSH 0.3.0-rc.4 或 0.3.0-rc.5、Node.js ≥22，目前仅在 Windows 实测。它增加默认关闭的 A 独立作息配置与可选内部心跳；4.1.1 未单独发布，其历史一致性修复随 4.2.0 交付。安装、升级与回退见 [4.2.0 安装、升级与使用](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/4.2.0-Install-and-Use)、[README](https://github.com/Sleeping-EN/dsh-whale-soulheart#readme) 与 [4.2.0 Release Notes](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.2/4.2.0-release-notes.md)。历史 3.4.0 原型文档仅作保留，不代表当前版本。

## 它是不是“只是提示词”？

4.2.0 提供双模式、共享 Schema/JSON 协议、状态读写、数据源管理、备份恢复、A 独立作息配置（预览/确认保存/撤销）与默认关闭的**可选 A 内部心跳**。内部心跳由 Host 插件自己的 timer 驱动、需用户单独确认，不调用模型、不发消息、不创建 DSH 原生 schedule 任务；A–H 其它模块并未因此全部实现，也没有完整记忆读写/注入或 Memory Core/Bridge。旧版“提示词自行续期 / 定时任务触发心跳”的说明只属于早期文档协议，不代表 4.2 内部心跳。

但这不意味着内容只是“换个说话风格”。协议规定了哪些模块可选、未选模块何时不出现、`rhythm.json` 的字段、何时安静、何时记录，以及上下文压力达到阈值时怎样提醒和保存要点。旧文档协议里的提示词续期任务只作历史说明；4.2.0 的正式 A 内部心跳改用 Host 插件 timer，并由用户单独授权。可复现流程见[一天闭环演练](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/walkthrough.md)。

## AI 真的有情绪吗？

Soulheart 不回答“机器是否拥有主观体验”这个哲学问题，也不要求使用者先接受任何答案。对外定位是 **结构化的连续性实践**。

- `mood` 是一个可记录、可读取、可影响表达的状态；
- `dream` 是睡眠时段生成的叙事记录，属于可选模块 B；
- 日记是写给助手自己的连续性记录，属于可选模块 F。

这些设计不以“AI 拥有人的情感”为事实前提。项目不宣称创造了生命、意识或灵魂。

## 为什么还需要“梦”和“日记”？

它们都是可选的，不想要就不要选。

- **梦（B）**：给睡眠时段留下一段可回顾的叙事，让人物的“今天”与“昨夜”产生联系。它不是科学意义上的睡眠研究，也不是意识证据。
- **日记（F）**：旧文档把日记作为连续性记录选项；旧日记得以 `memory_save` 写出的说法已随 4.1.1 修复线移除，4.2 没有日记自动写入，也没有记忆运行时。

如果只想保留作息与主动沟通，选 A 及需要的 G 即可。

## 必须安装哪些东西？

- **DSH**：当前必需。
- **DSH 插件模式**：需要 DSH，并把 Soulheart 作为插件安装；Document Mode 不需要 DSH 插件。
- **A 内部心跳**：4.2.0 由 Host 插件 timer 提供；**不依赖也不创建 `schedule_create`/`schedule_edit` 原生任务**。没有 timer 时只显示不可运行/暂停，配置仍可管理。
- **`dsh-memory-engine`**：不是 Soulheart 依赖。4.1.1 修复线已移除该旧依赖表述；本版本没有记忆运行时、F 日记自动写入或 H 记忆联动。
- **外部消息通道**：可选，与 A 内部心跳无关；A 心跳不发送消息。

## 会不会改到我已有的任务、状态或插件？

4.2.0 的 A 独立作息写入单独的 `a-routine.json`，确认后才保存；A 内部心跳只产生本地内部事件，不改 DSH 原生任务，也不会替你安装通道或记忆插件。既有 `rhythm.json`、文档备份与计划历史会保留；任何写入前先备份、预览并确认。不要手工改账本或其他插件的任务。

如果你在 DSH 对话里让它配置，务必先确认它给出的计划与目标 id。配置前的回滚步骤见[开始使用](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/getting-started.md)。

## 上下文保护会清空记忆吗？50% / 70% / 90% 是什么？

不会清空记忆库。上下文压缩只是把较早的对话压成摘要，腾出继续对话的空间；长期记忆与文件由各自的组件保存。

这里的百分比是 **上下文压力占压缩阈值的比例**，不是“占整个上下文窗口”的比例。协议建议在约 50% 时轻提醒、约 70% 时认真提醒、约 90% 时再提醒一次，并把确认的要点提前保存。提醒文案不固定，也不制造告别或倒计时感。详见[上下文保护](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/context-protection.md)。

## 跑心跳会不会花钱？

4.2.0 的正式 A 内部心跳只产生本地内部节律事件，**不调用模型、不发消息，因此本身不消耗模型 token**。早期文档协议中用模型轮次/主动消息实现心跳的做法不属于本功能的承诺；若使用其它模型功能或主动沟通，费用由相应功能与模型服务决定。Soulheart 不包含模型额度。

## 我的数据会在哪里？

`rhythm.json` 保存在你选择的本地位置；`config.json`、`a-routine.json`、计划历史与 heartbeat 账本/Host context 默认在 `$DSH_HOME/soulheart`（通常 `~/.dsh`，可用 `SOULHEART_CONFIG_FILE`/`SOULHEART_ROUTINE_FILE` 覆盖）。本版本没有记忆运行时，也没有 `dsh-memory-engine` 依赖。请勿把真实状态、日记、任务 id 或聊天记录发布到仓库、Issue 或本 Wiki。

Soulheart 没有自己的远程服务器；但使用 DSH 和模型服务时，对话仍会按你所使用的服务处理。

## 为什么只有很少的 Star，值得关注吗？

项目刚发布，Star、Fork 与提交次数只能说明还处于早期，不能证明质量或需求。它目前更适合作为：DSH 用法参考、长期陪伴与状态管理的实验、以及一份可讨论的设计样本。

如果你在寻找成熟、即装即用的插件，当前版本还不满足；可以留意[路线图](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/ROADMAP.md)中的 MVP 进展。

## 从哪里开始？

1. [项目 README](https://github.com/Sleeping-EN/dsh-whale-soulheart)
2. [开始使用](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/getting-started.md)
3. [一天闭环演练](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/walkthrough.md)
4. [模块清单](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/modules.md)
5. [版本规则](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/versioning.md)

问题与交流：[Issues](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose) · [Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions)
