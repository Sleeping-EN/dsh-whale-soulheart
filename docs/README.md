# Soulheart 文档导航

当前版本：**3.4.0**。当前包含 Phase 1.5 的可安装 DSH 原生插件原型：Host 只读读取真实 `rhythm.json`，Dashboard 显示状态与错误分类，并查询关联的心跳任务；不写状态、不修改任务、不接记忆。英文概览见 [README.en.md](../README.en.md)。

## 新读者阅读顺序

建议按以下顺序阅读：

1. 阅读 [项目简介与模块概览](../README.md)，了解 Soulheart 的定位与能力范围。
2. 阅读 [按需定制：模块清单](modules.md)，选择需要启用的模块。
3. 按 [开始使用](getting-started.md) 备份状态文件、创建专用定时任务并试运行。
4. 需要时再查阅 [rhythm.json 字段](rhythm-json.md)、[心跳提示词模板](heartbeat-prompt.md) 与 [上下文保护](context-protection.md)。

想先试 Phase 1.5 原生插件原型，请直接看 [原型说明](prototype.md)；它会只读读取真实 `rhythm.json`，但不会写入状态或修改你的任务。

## 全部文档

| 文档 | 适用读者 | 内容 |
| --- | --- | --- |
| [插件原型说明](prototype.md) | 想安装原型的人 | 3.4.0 原型的安装、运行截图、测试命令与边界 |
| [Phase 1.5 报告](phase-1.5.md) | 维护者、实现者 | 真实状态读取、心跳查询、生命周期、验收结果与待决定事项 |
| [开始使用](getting-started.md) | 新使用者 | 环境准备、配置流程、试运行、回滚与常见问题 |
| [模块清单](modules.md) | 新使用者、定制者 | A–H 模块的职责、字段、依赖，以及仅询问必要参数的方法 |
| [rhythm.json 字段](rhythm-json.md) | 使用者、实现者 | 状态文件字段、跨午夜规则、日期与隐私 |
| [心跳提示词模板](heartbeat-prompt.md) | 自行配置者 | 可复制模板、占位符、裁剪方式与格式说明 |
| [一天闭环演练](walkthrough.md) | 想快速理解的人 | 隔离、手动触发的示例与状态快照 |
| [上下文保护](context-protection.md) | 长期使用者 | DSH 默认压缩机制、50% / 70% / 90% 提醒、示例脚本与边界 |
| [版本规则](versioning.md) | 使用者、贡献者 | SemVer、自 3.1.0 起的版本策略与历史版本处理 |
| [插件化实施评估报告](plugin-assessment.md) | 维护者、实现者 | 当前仓库审查、DSH 插件机制、Dashboard 可行性、风险、阶段计划与验收标准 |
| [Phase 0 决策记录](plugin-phase0-decisions.md) | 维护者、实现者 | 心跳续期、作用域隔离与停用语义的方向、探针计划与放行条件（进行中） |
| [路线图](../ROADMAP.md) | 使用者、贡献者 | 下一阶段：DSH 插件 MVP 的范围、验收标准与后续方向 |
| [更新日志](../CHANGELOG.md) | 所有读者 | 自早期版本至 3.4.0 的主要变更 |
| [参与贡献](../CONTRIBUTING.md) | 反馈者、文档贡献者 | Issue、Pull Request、隐私要求与文案原则 |
| [发布清单](publishing.md) | 维护者 | 发布新版本、推送标签与创建 GitHub Release 的步骤 |

## 示例

- [examples/rhythm.json](../examples/rhythm.json)：完全去个人化的状态文件示例。
- [examples/context-watch.cjs](../examples/context-watch.cjs)：读取会话投影缓存并计算上下文压力的示例脚本。

示例仅用于说明格式或算法。请勿将真实的心情、梦境、纪念日或任务 id 写入公开仓库。
