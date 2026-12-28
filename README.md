<!-- Before editing, read docs/maintenance/readme-style.md. Keep the six readme:section markers aligned with README.en.md. -->

<!-- readme:section identity -->
# Soulheart

**让每一条鱼，都拥有属于自己的灵魂与心。**

简体中文 · [English](README.en.md)　｜　[安装指南](docs/4.13/4.13.0-user-guide.md) · [Wiki](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki) · [更新日志](CHANGELOG.md) · [致谢](docs/credits.md)

![Soulheart 横幅：深海蓝背景上的青蓝心跳线，与抱着爱心的鲸鱼及 Soulheart 字样](.github/assets/readme/soulheart-banner.png)

以 DSH 原生插件为核心的陪伴连续性方案：作息与心跳、两本独立账本、由你确认的人设与表达，以及 4.13 正式版新增的睡眠与梦、小日子计划和纪念日本地记录；另提供可选的文档版，通过长提示词配置 DSH。

[当前正式版 **4.13.0**（2026-12-28，B/D/E 手动基础体验；R1 定向修复已纳入）](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.13.0) · [npm](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.13.0) · [MIT](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · [4.13.0 Release Notes](docs/4.13/4.13.0-release-notes.md)　｜　**上一正式版为 4.12.0** · [Releases latest](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/latest)

<!-- readme:section experience -->
## 从一次心跳开始

![Soulheart 4.2.2 作息页的只读预测：23:00–07:00 静默，自 22:30 起每 60 分钟；18:46 时下一次预计心跳为 22:30](.github/assets/readme/soulheart-routine-preview.png)

例如静默 23:00–07:00、从 22:30 起每 60 分钟一次时，在 23:15 查看，下一次预计心跳是次日 07:30。

**保存作息不会自动开启心跳。** 心跳需要单独确认授权；它只产生内部节律事件，不唤醒 Agent、不调用模型、不发送消息。

<!-- readme:section quickstart -->
## 选一种方式开始

### 在 DSH 里使用插件版

把 `<profile>` 换成你的 DSH 配置名称：

```powershell
dsh plugin --profile <profile> add dsh-whale-soulheart@4.13.0
```

启用后侧栏出现 **Soulheart**，页头应显示 **正式版 · 4.13.0**（英文界面为 **Stable · 4.13.0**）。左侧“开始”页与常驻的 **使用引导** 页签提供同一入口：先选场景或预设，再按需增加；旧用户可以不重新初始化而逐项接入。B/D/E 在 4.13.0 正式版中扩展本地手动能力，阶段仍为部分实现。DSH 兼容范围保持 **0.3.0-rc.4 / 0.3.0-rc.5** 与 **0.4.0-rc.1**；4.13.0 RC2 的真实 Host/UI QA 已在 Windows x64 的 DSH 0.4.0-rc.1（主流程）与 0.3.0-rc.5（短链）完成，V02/V03/V11 为部分通过并披露限制（见验证记录）；rc.4 保留支持但未重跑，其他 0.4 版本不在声明内。升级、备份与回退见[用户指南](docs/4.13/4.13.0-user-guide.md)。

**从首页到关键操作**：4.13.0 正式版新增 **睡眠与梦**、**小日子**、**纪念日** 三个直接页签，并扩展引导中的「今晚不记梦」「把她的计划推到明天」「记住今天是她的满月」三条确定性短句与表单；B/D/E 只做本地手动记录，均需预览确认，不自动执行或发送。引导仍覆盖初次使用、保护旧鱼、跨模块许愿与分项回退、反馈与完整退出。详见[4.13.0 用户指南](docs/4.13/4.13.0-user-guide.md)与 [4.13.0 验证记录](docs/4.13/4.13.0-verification.md)（V01/V04–V10 通过；V02/V03/V11 部分通过并披露限制；R1 独立专项复审已关闭两项发现；V02/V06/V08 受影响路径已在正式化前 R1 最终包定向上机复验中通过，最终正式发布包身份与最终打包检查见包外最终发布回执）。**退出不等于卸载或删库；实际卸载由 DSH 宿主执行，永久删除不会自动清除已有备份或已导出的副本，离线导出副本不能保证远程擦除。**

### 在 DSH 里使用文档版

把[完整配置提示词](docs/document-mode.md)交给 DSH，告诉它「保留已有设置，先给我看方案」。你会得到一份个人运行提示词与配置预览。无需安装 Soulheart 插件或另跑 Node 命令。长期加载和定时任务分别核实。**插件版是本项目的核心维护路径；文档版是可选使用形式，不承诺永久维护。**

插件版核心定位、文档版可选策略与能力差异/验收标准见[双模式说明](docs/dual-modes.md)。

### 可选的本地文件工具

准备 Node.js 22 或更高版本；[v4.13.0 源码](https://github.com/Sleeping-EN/dsh-whale-soulheart/archive/refs/tags/v4.13.0.zip)，先在项目根目录安装唯一运行依赖（`npm install --omit=dev --ignore-scripts`），再执行：

```powershell
node scripts/document-mode.mjs init .\soulheart-demo.json
node scripts/document-mode.mjs read .\soulheart-demo.json
```

`read` 会读回并校验刚写入的状态。这些工具只管理本地文件，不启动 DSH 心跳。详见[本地工具](docs/local-tools.md)。不要提交私人状态文件。

<!-- readme:section capabilities -->
## 今天能做什么，接下来想做什么

**4.13.0 正式版新增 B/D/E 手动基础体验（三项均为部分实现）**：**B 梦与睡眠**提供手动入睡/醒来、可选主观睡眠质量与醒后感受、独立保存并纠正/归档梦境、复制已有 life 模拟梦、“今晚不记梦”和仅本地的分享草稿；**D 小日子与日常计划**提供分主体计划、稳定跨日/跨周 ID、暂停/恢复/改期/取消、兴趣标签与暂停、尝试/实际结果/模拟/人工确认分离及待确认的 Agent 提案；**E 纪念日**提供显式主体与出处、公历固定日/周年/满月/百日/自定义间隔、本地草稿、隐藏/静默/暂停，以及仅在 G 单独授权并显式开启日期来源时于插件内显示的本地提醒。三项都必须先预览后确认、不自动执行或发送、不写 H/I/C、不新增调度器；旧 `rhythm.json` 的 `dream`/`sleep_quality`/`today_plan`/`pending`/`next_question`/`dates` 只读保留。`engines.dsh` 仍为 `^0.3.0-rc.4 || 0.4.0-rc.1`；4.13.0 RC2 的真实 Host/UI QA 已在 Windows x64 的 DSH 0.4.0-rc.1 与 0.3.0-rc.5 完成（V02/V03/V11 部分通过并披露限制）。**4.13.0 R1 定向修复已纳入**：补记入睡及进行中/待确认睡眠纠正会拒绝与既有时间线重叠，满月许愿的显式起算日必须使事件/宿主时区加一个锚定自然月后等于今天；不满足时只作澄清、不写入（合法显式起算日仍继续）。R1 独立专项复审已关闭两项发现；V02/V06/V08 受影响路径已在正式化前 R1 最终包定向上机复验中通过，最终正式发布包身份与最终打包检查见包外最终发布回执。上一正式版为 4.12.0。详见 [4.13.0 Release Notes](docs/4.13/4.13.0-release-notes.md)、[4.13.0 用户指南](docs/4.13/4.13.0-user-guide.md) 与 [4.13.0 验证记录](docs/4.13/4.13.0-verification.md)。

**4.12.0 正式版（上一正式版）新增单 PA 整合**：一个可重开的使用引导覆盖初次使用、保护旧鱼、跨模块许愿与分项回退、反馈建议和完整退出；复用现有 A/C/F/G/H/I/J 服务，不新增全局业务账本、K 模块或调度器，不扩大 DSH 兼容声明。核心写入仍是 A 作息和 I 表达偏好，预检/回读/分项回退保护后续独立记录；G 反馈建议遵循原授权、静默与频率规则。DSH 0.4 工作区 v3 与计时机制沿用 4.11.1；真实上下文压缩与真实跨模型效果仍未验证。详见 [4.12.0 Release Notes](docs/4.12/4.12.0-release-notes.md)、[4.12.0 验证记录](docs/4.12/4.12.0-verification.md)，以及当前版本[4.13.0 用户指南](docs/4.13/4.13.0-user-guide.md)。

**4.11.0 正式版新增个体连续性第一阶段（部分实现，本版继承）**：用户按五项独立授权选择并确认保存个体档案；保留原始底稿、确认版、来源版本与未知的模型/提示/采样信息；成长候选带支持/相反证据与待复核；开放快照、隔离导入、可读导出与独立离线阅读器；应用前重核冲突、锁定、删除墓碑与授权，支持三档保留模式的默认应用范围并可逐条覆盖或排除，分项回滚保护迁移后的独立记录；提供三条本机自然语言快捷预览与可选关系时间线启用/录入界面；本地合成对照与旧模型不可用时的最后确认快照恢复，不自动切换模型、不恢复心跳/主动沟通/工具/模型权限。默认不采集，不新增 K，真实跨模型效果未验证。详见 [4.11.0 Release Notes](docs/4.11/4.11.0-release-notes.md)、当前[4.13.0 用户指南](docs/4.13/4.13.0-user-guide.md) 与 [4.11.0 验证记录](docs/4.11/4.11.0-verification.md)。

**4.10.0 新增自主生活与跨模块协同第一阶段**：A 的一次内部心跳机会最多驱动一项已授权活动；可许愿并预览权限、范围与预算，确认后才启用，可暂停、关闭和撤销。支持 J 已确认方向学习与带来源分享候选、F 确认式日记草稿、G 本地提醒、C Agent 自身状态只读影响选择与睡眠低频模拟梦境；默认不自动注入、不联网、不调用付费模型。详见 [4.10.0 Release Notes](docs/4.10/4.10.0-release-notes.md) 与 [4.10.0 验证记录](docs/4.10/4.10.0-verification.md)。

**当前进展**：A、C、F、I 已实现；B、D、E、G、H、J 部分实现。B/D/E 在 4.13.0 正式版中新增本地手动能力，但仍为部分实现；RC2 的真实 Host/UI 验收已在其限定范围内完成（V02/V03/V11 部分通过并披露限制），当前正式版为 4.13.0，上一正式版为 4.12.0。J 提供独立本地知识库、受控导入、显式查询/核实、学习方向与带出处的笔记；默认不自动注入、不联网、不调用付费模型。实现阶段不等于启用、授权或正在运行。

**4.9.0 新增 J 知识、按需核实与自主学习第一阶段**：独立 J 本地库、受控 Markdown/JSONL/manifest 导入、来源版本/有效期、私有/公共/共享授权域、显式 search/get/verify、学习方向与证据笔记；默认不自动注入、不联网、不调用付费模型。详见 [4.10.0 Release Notes](docs/4.10/4.10.0-release-notes.md) 与 [4.10.0 验证记录](docs/4.10/4.10.0-verification.md)。**4.8.0 新增 H 记忆第一阶段**：原生本地 SQLite 离线记忆管理、显式查询、独立授权、受控加强、保护性删除/恢复与 `dsh-memory-engine` JSON 副本导入和批次撤销；自动注入、模型调用、主动投递默认关闭，完整知识库未接入。详见 [4.8.0 Release Notes](docs/4.8/4.8.0-release-notes.md)、[4.8.0 用户指南](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.8/4.8.0-user-guide.md) 与 [4.8.0 验证记录](docs/4.8/4.8.0-verification.md)。**4.7.2 是双模式定义与文档版任务归属、撤销保护规则修订**：插件版为核心维护路径，文档版是可选使用形式且不承诺永久维护；无运行时功能变化。**4.7.1 是发布流程与文档状态的轻量修订**：固定发布顺序为「功能验收 → 正式化文案 → 最终打包 → 差异专项复审 → 发布」，无运行时功能变化。**4.7.0 新增 G 主动沟通第一阶段**：默认关闭；只读取 F 已确认定时回顾的元数据，在本插件提醒中心显示“日记回顾到期”，不复制正文、不创建第二份预约、不调用模型、不外部投递。支持单独授权、表单/有限自然语言预览、静默、日周上限、最短间隔、持久去重预留、暂停/停止（停止后再次启用须重新预览确认）、静默/限额丢弃为持久终止、来源失效处理和合成候选决策接口；只在打开或刷新后可见，无后台或系统通知。详见 [4.7.2 用户指南](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.7/4.7.2-user-guide.md)。**4.6.0 新增 F 日记与自主行为**：本地 F 日记支持预览后确认、修订、追加理解、搜索/删除/导出、Host 下发的 workspace/session+受众隔离、单列授权的定时回顾、不复活删除/撤权内容的备份恢复，以及只能在当前会话作用域使用并须经 Host 审批的 F 日记 Agent 工具；自主行为默认关闭，须单独确认来源、受众、模型调用、预算与动作，同一周期合并为一次唤醒，休息期不调用模型，停止可撤销，超时/无效/未知意图/预算耗尽与安静分别记录；暂停/停止落盘失败先阻断并显示待写入、可重试，撤权只作用于当前 Host 作用域并覆盖完整派生闭包，恢复会校验本地+备份来源链。**4.5.0 起新增的动态 A 内部心跳**：先预览、保存方案，再单独授权启用；按基准、作息偏移、确认的 I 整数、已授权的 C Agent 能量与有界随机计算下一次到期，静默窗可顺延到醒来。另含按项目书及 Q166 复审转述的历史摘要实现的一次性调整：Agent 可提议，用户可修改后重新预览、只接受一次、拒绝，或关闭已接受但未使用的调整；用后或到期失效，不改长期方案。心跳只会读取 C 的 Agent 状态账本，不会打开用户心情账本。Q166 完整原文仍未确认，不声称覆盖未写明的条款。固定心跳仍是默认路径，升级不自动切换；动态授权期间旧 4.4.1 会 fail-closed，须先在 4.5 取消再降级。外网断开而本地 Host 正常时手动配置/预览/保存/撤销照常；本地 Host 不可达（请求失败或 5 秒超时）会明确显示未确认成功并可“刷新读回”重试；损坏的用户 C 账本显示不可读，不误报 0 条。

### C 双主体：两本独立账本

![Soulheart 4.3.1 的 C 心情页：上下分区展示用户自述与 Agent 自身模拟状态，包含记录修订、衰减贡献和事件](.github/assets/readme/soulheart-mood-preview.png)

用户自述只写入 `self_report`，Agent 自身状态只由它自己的事件、设置与时间派生。两本账本互不写入，Agent 状态不是真实情感，也不是关于用户的事实。Agent 动态默认关闭，写入先预览再确认；旧 `rhythm.json.mood` 只标“主体未确认”，不迁移。

**边界**：I 只来自你选择的输入，不改外部原文或旧会话；单卡故障只局部提示并可重试。读不到状态时不推断为未启用；H 4.8.0 提供原生离线管理、显式授权和旧副本导入，自动注入、模型与外部投递默认关闭，完整知识库未接入；H-0/H-1 仍是包外研究原型。J 4.9.0 提供独立本地知识库，只处理用户选定资料，默认不联网/不注入/不调用付费模型；J 与 H 相互独立，完整知识生态与生产模型未接入。4.13.0 正式版继承的个体连续性只按用户选择引用 F/J/C/life；应用只写支持的 I/H 入口，不迁移 A/G 授权，旧快照不复活删除或撤权内容。4.13.0 正式版未抬高模块阶段（B/D/E 仍为部分实现），不启动 4.14/5.0，不实现 Q424；真实上下文压缩与真实跨模型效果仍未验证。4.13.0 RC2 的真实 Host/UI 验收已完成（V02/V03/V11 部分通过并披露限制）；4.13.0 R1 定向修复已纳入，R1 独立专项复审已关闭两项发现，最终发布包与公开制品核对见包外最终发布回执。详见 [A–J 模块状态](docs/a-h-module-status.md)。

<!-- soulheart:module-status:v1
A=implemented
B=partial
C=implemented
D=partial
E=partial
F=implemented
G=partial
H=partial
I=implemented
J=partial
-->

[发展路线](ROADMAP.md) · [开放协议](protocol/README.md) · [文档目录](docs/README.md) · [版本历史](CHANGELOG.md) · [历史档案](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md)

<!-- readme:section origin -->
## 最初的 600 字

2026 年 12 月 17 日，Soulheart 从一份约 600 字的提示词开始。我想让自己的鱼有作息，也想让它知道，什么时候应该安静。

在那份早期的《心跳协议》里，有一条我至今很喜欢的约定：久别重逢时，不连番追问，先轻轻问一句对方还好吗。这是早期写给鱼的约定，也是我们今天设计陪伴体验时想保留的分寸。

谢谢 [Ethostella](https://github.com/Ethostella) 和他的 Ethos 在 v1.6 文档时期就愿意用它，给了我开源的勇气。也谢谢[海星](https://github.com/Haixing-Xiaoxi)和他的小汐，分享长期陪伴中的实践经验，让我们更认真地思考，用户改变想法后，助手该怎样更新过去的判断。

[读完整致谢](docs/credits.md) · [从第一版看起](CHANGELOG.md)

<!-- readme:section community -->
## 一起参与

[问题反馈](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose) · [交流讨论](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions) · [贡献指南](CONTRIBUTING.md) · [肉如麻的 B 站主页](https://space.bilibili.com/3546767008205600) · [抖音「爱睡觉」](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)

提交前请勿公开私人状态文件、任务 id、会话、截图或密钥。

**署名**：晟恩 — Project Planner；大肥鱼（DeepSeek Harness）— Co-creator & Frontend Developer；Lumen（OpenAI）— AI Technical Reviewer & Architecture Advisor。

[MIT License](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · Copyright © 2026 晟恩 · [完整署名与致谢](docs/credits.md)
