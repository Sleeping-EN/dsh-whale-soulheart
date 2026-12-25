<!-- Before editing, read docs/maintenance/readme-style.md. Keep the six readme:section markers aligned with README.en.md. -->

<!-- readme:section identity -->
# Soulheart

**让每一条鱼，都拥有属于自己的灵魂与心。**

简体中文 · [English](README.en.md)　｜　[安装指南](docs/4.4/4.4.0-user-guide.md) · [Wiki](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki) · [更新日志](CHANGELOG.md) · [致谢](docs/credits.md)

![Soulheart 横幅：深海蓝背景上的青蓝心跳线，与抱着爱心的鲸鱼及 Soulheart 字样](.github/assets/readme/soulheart-banner.png)

Soulheart 是一款为 DeepSeek Harness（DSH）设计的开源插件。你可以给自己的鱼设定作息，预览下一次心跳，随时暂停或取消；4.3 系列用两本相互独立的心情账本保存用户自述与 Agent 自身的模拟状态；4.4.0 正式版加入按需添加的总览卡片和独立的人设与表达管理。没有 DSH，也可以用独立文档模式在本地管理状态文件。

[当前正式版 **4.4.0**](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.4.0) · [npm](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.4.0) · [MIT](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · [4.4.0 Release Notes](docs/4.4/4.4.0-release-notes.md)

让 AI 拥有属于自己的时间、记忆与心事。让陪伴拥有连续性，让成长拥有记录，让自由不受平台限制。

代码负责可靠性，协议负责开放性，用户负责最终授权。

<!-- readme:section experience -->
## 从一次心跳开始

![Soulheart 4.2.2 作息页的只读预测：23:00–07:00 静默，自 22:30 起每 60 分钟；18:46 时下一次预计心跳为 22:30](.github/assets/readme/soulheart-routine-preview.png)

*实机截图：DSH 0.3.0-rc.5 中 Soulheart 4.2.2 的「作息」只读预测。使用合成数据，不含本机路径或会话信息：Asia/Shanghai，23:00–07:00 静默，自 22:30 起每 60 分钟。截图时 18:46，下一次预计心跳为 22:30；睡窗结束后的首个候选为次日 07:30。[查看原图](.github/assets/readme/soulheart-routine-preview.png)*

假设你把静默时间设为晚上 11 点到早上 7 点，计划从晚上 10 点半起每小时一次。**到了夜间，预览会跳过静默窗内的候选；例如在 23:15 查看时，下一次预计心跳是次日 07:30。**

**保存作息不会自动开启心跳。** 你需要另行确认授权。当前心跳只记录内部事件，不会唤醒 Agent、调用模型或给你发消息。

<!-- readme:section quickstart -->
## 选一种方式开始

### 已经在用 DSH

在终端里把 `<profile>` 换成你的 DSH 配置名称，再运行下面的命令。

```powershell
dsh plugin --profile <profile> add dsh-whale-soulheart@4.4.0
```

启用成功后，DSH 侧栏会出现 **Soulheart**。打开它，在 **数据源** 选择已有文件或创建新文件；看到状态页后，先预览作息，确认合适再保存。心跳授权需要单独确认。

Windows 已验证 DSH 0.3.0-rc.4 和 rc.5。其他版本、升级与回退见[4.4.0 用户指南](docs/4.4/4.4.0-user-guide.md)。

### 想先在本地试试

准备 Node.js 22 或更高版本，下载并解压 [v4.4.0 源码](https://github.com/Sleeping-EN/dsh-whale-soulheart/archive/refs/tags/v4.4.0.zip)，在项目根目录打开终端。以下示例使用新的文件名，请勿把私人状态文件提交到仓库。

```powershell
node scripts/document-mode.mjs init .\soulheart-demo.json
node scripts/document-mode.mjs read .\soulheart-demo.json
```

初始化成功后，终端会给出新建文件的路径；`read` 会读回并校验刚才写入的状态。文档模式可独立管理状态文件，不提供 DSH 宿主计时器。[查看文档模式、备份与导出](docs/document-mode.md)

<!-- readme:section capabilities -->
## 今天能做什么，接下来想做什么

| 你关心的事 | 当前进展 |
| --- | --- |
| 作息和心跳 | **已可用**：可以预览、授权、暂停、恢复和取消 |
| 心情（C） | **已实现（4.3 系列）**：用户自述与 Agent 自身模拟状态各有独立账本，支持更正、对比、解释、开关与重置；旧 `mood` 只标“主体未确认”，不自动迁移 |
| 人设与表达（I） | **4.4.0 正式版新增**：独立管理用户选择的人设来源、长期偏好、锁定与版本；预览确认后保存，可回滚、脱敏导出，并用 Host systemPrompt 验证挂接 |
| 日常小计划 | **部分可用**：可以手动维护日常字段和既有受控计划；没有自动提醒 |
| 长期记忆和主动沟通 | **研究中 / 规划中**：当前版本不会自动建立长期记忆或主动联系你 |

### C 心情：两本独立账本

![Soulheart 4.3.1 的 C 心情页：上下分区展示用户自述与 Agent 自身模拟状态，包含记录修订、衰减贡献和事件](.github/assets/readme/soulheart-mood-preview.png)

*实机截图：隔离 DSH 0.3.0-rc.5 中 Soulheart 4.3.1 的 C 心情页。使用合成数据，不含本机路径或会话信息：两条用户自述，以及一条 Agent 自身事件和按时间派生的模拟状态。*

在 **Soulheart → 心情**，用户自述按“预览新增 → 确认应用”保存，可更正、撤销或删除（可撤销）。Agent 自身模拟状态**默认关闭**；启用、设置、事件与重置都先预览再确认。两本账本由同一个工作区绑定，但用户记录不会写入 Agent 账本，Agent 的状态也不能当作用户事实。

**双主体心情的边界（4.3 系列）**：用户自述账本只写入 `self_report`，Agent 自身模拟状态只由它自己的事件、设置与时间派生，两本账本互不写入；Agent 不是真实情感，也不是关于用户的事实。Agent 动态默认关闭，开启、修改、重置或进行其他变更都要先预览再确认。用户记录更正/撤销/删除均保留修订；**永久删除必须单独确认**，会从权威账本移除记录及修订，但既有自动备份和已导出的副本不会自动清除。旧 `rhythm.json.mood` 只标“主体未确认”，不迁移。详见 [4.4.0 用户指南](docs/4.4/4.4.0-user-guide.md) 与 [4.4.0 Release Notes](docs/4.4/4.4.0-release-notes.md)。

**控制台与人设（4.4.0 正式版）**：总览默认没有卡片，点“管理卡片”按需添加；布局独立保存。移除或隐藏卡片只改显示，不停止心跳、不撤销授权、不删除数据；单卡读取或渲染异常只局部提示并可重试，其他卡与目录继续可用。I 可单独使用，人设来源只来自你选择的输入；外部原文与旧会话历史不被修改，预览、确认、回读、版本回滚和脱敏导出见 [4.4.0 用户指南](docs/4.4/4.4.0-user-guide.md)。

**A–I 实现阶段（4.4.0 正式版）**：A、C、I 已实现；B、D、E 部分实现；F 规划；G、H 研究。实现阶段与启用、授权、运行状态分开展示；读不到状态时不推断为未启用。H-0/H-1 是包外研究原型。能力状态以 [A–I 模块状态](docs/a-h-module-status.md) 为准。

<!-- soulheart:module-status:v1
A=implemented
B=partial
C=implemented
D=partial
E=partial
F=planned
G=research
H=research
I=implemented
-->

[模块状态](docs/a-h-module-status.md) · [发展路线](ROADMAP.md) · [开放协议](protocol/README.md) · [文档目录](docs/README.md) · [版本历史](CHANGELOG.md)

更早的指南（[3.x 文档](docs/modules.md)、[getting-started](docs/getting-started.md)、[heartbeat-prompt](docs/heartbeat-prompt.md)、[walkthrough](docs/walkthrough.md)）作为历史资料保留；它们描述早期手动协议，不代表当前插件能力。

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
