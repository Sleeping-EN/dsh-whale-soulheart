<!-- Before editing, read docs/maintenance/readme-style.md. Keep the six readme:section markers aligned with README.en.md. -->

<!-- readme:section identity -->
# Soulheart

**让每一条鱼，都拥有属于自己的灵魂与心。**

简体中文 · [English](README.en.md)　｜　[安装指南](docs/4.4/4.4.1-user-guide.md) · [Wiki](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki) · [更新日志](CHANGELOG.md) · [致谢](docs/credits.md)

![Soulheart 横幅：深海蓝背景上的青蓝心跳线，与抱着爱心的鲸鱼及 Soulheart 字样](.github/assets/readme/soulheart-banner.png)

Soulheart 是为 DeepSeek Harness（DSH）设计的开源陪伴插件：作息与心跳、两本独立的心情账本，以及由你确认的人设与表达；没有 DSH 时也可用独立文档模式。

当前稳定版是 **4.4.0**；**4.4.1** 是文档治理与安装包精简候选，尚未发布。[当前候选 **4.4.1**](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.4.1) · [npm](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.4.1) · [MIT](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · [4.4.1 Release Notes](docs/4.4/4.4.1-release-notes.md)

<!-- readme:section experience -->
## 从一次心跳开始

![Soulheart 4.2.2 作息页的只读预测：23:00–07:00 静默，自 22:30 起每 60 分钟；18:46 时下一次预计心跳为 22:30](.github/assets/readme/soulheart-routine-preview.png)

*实机截图：DSH 0.3.0-rc.5 中 Soulheart 的「作息」只读预测。合成数据：Asia/Shanghai，23:00–07:00 静默，自 22:30 起每 60 分钟。*

例如静默 23:00–07:00、从 22:30 起每 60 分钟一次时，在 23:15 查看，下一次预计心跳是次日 07:30。

**保存作息不会自动开启心跳。** 心跳需要单独确认授权；它只产生内部节律事件，不唤醒 Agent、不调用模型、不发送消息。

<!-- readme:section quickstart -->
## 选一种方式开始

### 已经在用 DSH

把 `<profile>` 换成你的 DSH 配置名称：

```powershell
dsh plugin --profile <profile> add dsh-whale-soulheart@4.4.1
```

启用后侧栏出现 **Soulheart**。在 **数据源** 选择或创建文件，先预览再确认。Windows 已验证 DSH 0.3.0-rc.4 / rc.5；其他版本与平台见[用户指南](docs/4.4/4.4.1-user-guide.md)。

**从首页到关键操作**：安装见指南 §2，升级见 §3，授权见 §5，备份、恢复与删除见 §9，回退见 §10。完整步骤、权限边界与数据位置都以[4.4.1 用户指南](docs/4.4/4.4.1-user-guide.md)为准。**永久删除不会自动清除已有自动备份或已导出的副本。**

### 想先在本地试试

准备 Node.js 22 或更高版本，下载并解压 [v4.4.1 源码](https://github.com/Sleeping-EN/dsh-whale-soulheart/archive/refs/tags/v4.4.1.zip)，先在项目根目录安装唯一运行依赖（`npm install --omit=dev --ignore-scripts`），再执行：

```powershell
node scripts/document-mode.mjs init .\soulheart-demo.json
node scripts/document-mode.mjs read .\soulheart-demo.json
```

`read` 会读回并校验刚写入的状态。独立文档模式不连接 DSH、不提供宿主计时器；详见 [Document Mode](docs/document-mode.md)。不要提交私人状态文件。

<!-- readme:section capabilities -->
## 今天能做什么，接下来想做什么

| 你关心的事 | 当前进展 |
| --- | --- |
| 作息和心跳 | **已实现**：预览、单独授权、暂停、恢复、取消；默认关闭 |
| 心情（C） | **已实现**：用户自述与 Agent 自身模拟状态是两本独立账本，可更正、对比、解释、重置 |
| 人设与表达（I） | **4.4.0 正式版**：独立来源、长期偏好、锁定与版本；预览确认、回滚、脱敏导出与 Host 挂接验证 |
| 控制台 | **4.4.0 正式版**：总览默认空白，按需添加；移除或隐藏只改显示，不停止心跳、不撤销授权、不删除数据 |
| 其他模块 | B、D、E 部分实现；F 规划；G、H 研究；实现阶段与运行状态分开 |

### C 双主体：两本独立账本

![Soulheart 4.3.1 的 C 心情页：上下分区展示用户自述与 Agent 自身模拟状态，包含记录修订、衰减贡献和事件](.github/assets/readme/soulheart-mood-preview.png)

*实机截图：隔离 DSH 0.3.0-rc.5 中 Soulheart 的 C 心情页；合成数据。*

用户自述只写入 `self_report`，Agent 自身状态只由它自己的事件、设置与时间派生。两本账本互不写入，Agent 状态不是真实情感，也不是关于用户的事实。Agent 动态默认关闭，写入先预览再确认；旧 `rhythm.json.mood` 只标“主体未确认”，不迁移。

**边界**：I 的来源只来自你选择的输入，不改外部原文或旧会话；控制台单卡异常只局部失败并可重试。A、C、I 已实现；B、D、E 部分实现，F 规划，G、H 研究。读不到状态时不推断为未启用；H-0/H-1 是包外研究原型。详见 [A–I 模块状态](docs/a-h-module-status.md)。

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

[模块状态](docs/a-h-module-status.md) · [发展路线](ROADMAP.md) · [开放协议](protocol/README.md) · [文档目录](docs/README.md) · [版本历史](CHANGELOG.md) · [历史档案](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md)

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
