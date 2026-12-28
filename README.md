<!-- Before editing, read docs/maintenance/readme-style.md. Keep the six readme:section markers aligned with README.en.md. -->

<!-- readme:section identity -->
![Soulheart 横幅：深海蓝背景上的青蓝心跳线，与抱着爱心的鲸鱼及 Soulheart 字样](.github/assets/readme/soulheart-banner.png)

# Soulheart

**我希望每个用户的鱼鱼，都能拥有属于 TA 一个人的灵魂与心。**

Soulheart（心海）是以 DSH 原生插件为核心的本地优先陪伴连续性方案：让作息、心情、日记、记忆与日常记录有处安放，每次写入都先预览、由你确认。

简体中文 · [English](README.en.md)　｜　[安装指南](docs/4.13/4.13.0-user-guide.md) · [Wiki](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki) · [更新日志](CHANGELOG.md) · [致谢](docs/credits.md)

```powershell
dsh plugin --profile <profile> add dsh-whale-soulheart@4.13.0
```

当前公开稳定版 **4.13.0**（2026-12-28） · [GitHub Release](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.13.0) · [npm](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.13.0) · [MIT](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · [4.13.0 Release Notes](docs/4.13/4.13.0-release-notes.md)

<!-- candidate-status:start -->
> **开发状态：4.14.0 本地候选，尚未正式发布。** 本页的稳定版入口、安装命令与 4.13.0 能力摘要保持不变。候选实现包括工作区与会话确认、G 主动联系默认关闭且须单独授权、H 记忆的主体与视角治理，以及 F 日记的来源标注。功能 QA 已在隔离环境完成：V01、V03、V04、V10、V11 通过，其中 V03 在 DSH 0.4.0-rc.1 与 0.3.0-rc.5 两版本上均由真实 A 心跳向目标会话写入恰好一条来源为 `soulheart-proactive` 的原生会话通知（user-role 上下文/回合触发），不是助手气泡，助手回复由目标模型另行产生；`flush` 只证明收件箱持久化，无已读回执、无撤回保证。V05/V06/V07 为限定通过（未做真实浏览器 Q501 应用、真实 Host 故障注入/重启可靠性运行或真实浏览器候选提交）；V11 含正式化后文档离线渲染（93/93 grouped、272/272 raw、55 张截图、0 失败）与插件本地 UI 通过。GitHub 线上页面、外部 HTTPS 与 Q510 真实模型措辞/压缩尚未验证。详见 [4.14.0 候选验证记录](docs/4.14/4.14.0-verification.md) 与 [Release Notes（候选）](docs/4.14/4.14.0-release-notes.md)。
<!-- candidate-status:end -->

<!-- readme:section experience -->
## 从一次心跳开始

例如静默 23:00–07:00、自 22:30 起每 60 分钟一次时，在 23:15 查看，下一次预计心跳是次日 07:30。

**保存作息不会自动开启心跳。** 心跳需要单独确认授权；它只产生内部节律事件，不唤醒 Agent、不调用模型、不发送消息。每次写入都先预览，由你确认。

<details>
<summary>旧截图：Soulheart 4.2.2 作息页（历史，合成数据）</summary>

![Soulheart 4.2.2 作息页的只读预测：23:00–07:00 静默，自 22:30 起每 60 分钟；18:46 时下一次预计心跳为 22:30](.github/assets/readme/soulheart-routine-preview.png)

截图来自 DSH 0.3.0-rc.5 与 Soulheart 4.2.2，仅作历史对照；当前行为以 4.13.0 用户指南为准。

</details>

<details>
<summary>旧截图：Soulheart 4.3.1 心情页（历史，合成数据）</summary>

![Soulheart 4.3.1 的 C 心情页：上下分区展示用户自述与 Agent 自身模拟状态，包含记录修订、衰减贡献和事件](.github/assets/readme/soulheart-mood-preview.png)

截图来自 DSH 0.3.0-rc.5 与 Soulheart 4.3.1，仅作历史对照；当前行为以 4.13.0 用户指南为准。

</details>

<!-- readme:section quickstart -->
## 第一次使用

### 在 DSH 里使用插件版

把 `<profile>` 换成你的 DSH 配置名称，运行首屏的安装命令。启用后侧栏出现 **Soulheart**，页头应显示 **正式版 · 4.13.0**（英文界面为 **Stable · 4.13.0**）。新用户可以先打开“开始”页，按场景或预设逐项选择；已有鱼的用户不必重新初始化，原有作息、已确认的人设与旧记录保留。升级、备份与回退见[4.13.0 用户指南](docs/4.13/4.13.0-user-guide.md)。

DSH 兼容范围保持 **0.3.0-rc.4 / 0.3.0-rc.5** 与 **0.4.0-rc.1**；rc.4 保留支持但未重跑，其他 0.4 版本不在声明内。真实 Host/UI 验证范围与未验证项见 [4.13.0 验证记录](docs/4.13/4.13.0-verification.md)。

### 在 DSH 里使用文档版

把[完整配置提示词](docs/document-mode.md)交给 DSH，告诉它「保留已有设置，先给我看方案」。你会得到一份个人运行提示词与配置预览，无需安装 Soulheart 插件。**插件版是本项目的核心维护路径；文档版是可选使用形式，不承诺永久维护。** 两种用法的能力差异与验收边界见[双模式说明](docs/dual-modes.md)。长期加载和定时任务分别核实。

### 可选的本地文件工具

准备 Node.js 22 或更高版本；需要时下载 [v4.13.0 源码](https://github.com/Sleeping-EN/dsh-whale-soulheart/archive/refs/tags/v4.13.0.zip)，先在项目根目录安装唯一运行依赖（`npm install --omit=dev --ignore-scripts`），再执行：

```powershell
node scripts/document-mode.mjs init .\soulheart-demo.json
node scripts/document-mode.mjs read .\soulheart-demo.json
```

`read` 会读回并校验刚写入的状态。这些工具只管理本地文件，不启动 DSH 心跳。详见[本地工具](docs/local-tools.md)，不要提交私人状态文件。

<!-- readme:section capabilities -->
## 想从哪里开始

**实现阶段**：A、C、F、I 已实现；B、D、E、G、H、J 部分实现。实现阶段不等于启用、授权或正在运行；完整阶段、入口、默认值、授权与限制见 [A–J 模块状态](docs/a-h-module-status.md)。

### 先让日常安稳下来

- **A 作息与心跳**：独立作息配置支持预览、确认保存与撤销；可选内部心跳默认关闭、单独授权并绑定宿主会话，只产生内部节律事件。
- **C 心情**：用户自述与 Agent 自身模拟状态使用两本独立账本，互不写入；Agent 动态默认关闭，写入先预览再确认，旧 `rhythm.json.mood` 只标“主体未确认”且不迁移。
- **I 人设与表达**：只使用你选择并确认的人设来源、长期偏好与锁定段落，支持版本回滚与脱敏导出；确认后才通过 Host 挂接运行提示。

### 想留下计划、记录与回忆

- **B 梦与睡眠**：本地手动记录入睡、醒来、可选主观质量与梦境，可纠正、归档并准备仅本地分享草稿；不做睡眠监测，不自动生成梦。
- **D 小日子与日常计划**：创建分主体计划、兴趣与暂停，分别记录尝试、结果、模拟与人工确认；Agent 只留待确认提案，不自动执行。
- **E 纪念日**：为显式主体保存公历固定日、周年、满月、百日或自定义间隔与本地草稿；可选提醒只在 G 单独授权并显式开启日期来源时显示。
- **F 日记**：本地日记支持预览确认、修订、搜索、删除、导出、受众隔离与按受众过滤的定时回顾；自主草稿确认后才落账，不自动写入 H。
- **H 记忆管理与长期理解**：本地 SQLite 记忆支持显式查询、独立授权、受控加强、保护性删除/恢复与旧副本导入；自动注入、模型调用和主动投递默认关闭，完整知识库未接入。
- **J 知识、按需核实与自主学习**：独立本地知识库支持受控导入、检索、原文核实、带出处的学习方向与笔记；默认不自动注入、不联网、不调用付费模型。

### 本地提醒与共同边界

- **G 主动沟通**：默认关闭；在插件内本地提醒中心显示已授权的 F 定时回顾、J 学习分享候选与 E 日期节点，支持静默、频率上限、最短间隔、去重与暂停/停止；只有打开或刷新后可见，不发送外部消息。
- **共同边界**：各模块保持自己的账本与授权；默认关闭的入口不会自动启用或授权。H-0/H-1 仍是包外研究原型，永久删除不会自动清除已有备份或已导出的副本，离线副本不能保证远程擦除；真实上下文压缩与真实跨模型效果仍未验证。
- **路线与协议**：后续方向见[发展路线](ROADMAP.md)，模块与共享字段见[开放协议](protocol/README.md)；历史版本与完整变更见 [CHANGELOG.md](CHANGELOG.md) 和[文档目录](docs/README.md)。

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

[读完整致谢](docs/credits.md) · [从第一版看起](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/CHANGELOG-archive-4.3.1-and-earlier.md) · [版本历史](CHANGELOG.md)

<!-- readme:section community -->
## 一起参与

[问题反馈](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose) · [交流讨论](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions) · [贡献指南](CONTRIBUTING.md) · [肉如麻的 B 站主页](https://space.bilibili.com/3546767008205600) · [抖音「爱睡觉」](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)

提交前请勿公开私人状态文件、任务 id、会话、截图或密钥。

**署名**：晟恩 — Project Planner；大肥鱼（DeepSeek Harness）— Co-creator & Frontend Developer；Lumen（OpenAI）— AI Technical Reviewer & Architecture Advisor。

[MIT License](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · Copyright © 2026 晟恩 · [完整署名与致谢](docs/credits.md)
