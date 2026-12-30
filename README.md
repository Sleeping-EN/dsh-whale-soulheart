<!-- Before editing, read docs/maintenance/readme-style.md. Keep the six readme:section markers aligned with README.en.md. -->

<!-- readme:section identity -->
![Soulheart 横幅：深海蓝背景上的青蓝心跳线，与抱着爱心的鲸鱼及 Soulheart 字样](.github/assets/readme/soulheart-banner.png)

# Soulheart

**我希望每个用户的鱼鱼，都能拥有属于 TA 一个人的灵魂与心。**

Soulheart（心海）是以 DSH 原生插件为核心的本地优先陪伴连续性方案：让作息、心情、日记、记忆与日常记录有处安放，每次写入都先预览、由你确认。

简体中文 · [English](README.en.md)　｜　[安装指南](docs/4.17/4.17.0-user-guide.md) · [Wiki](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki) · [更新日志](CHANGELOG.md) · [致谢](docs/credits.md)

```powershell
dsh plugin --profile <profile> add dsh-whale-soulheart@4.17.0
```

当前公开稳定版 **4.17.0**（2026-12-30） · [GitHub Release](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.17.0) · [npm](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.17.0) · [MIT](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · [4.17.0 Release Notes](docs/4.17/4.17.0-release-notes.md)

<!-- candidate-status:start -->
> **4.18.0 本地候选，尚未正式发布。** 本分支只交付本地候选包等待复审：不推送、不发布、不合并 main、不打标签、不同步 Wiki。公开安装入口仍是上方 4.17.0；候选说明见 [4.18.0 Release Notes](docs/4.18/4.18.0-release-notes.md)。
<!-- candidate-status:end -->

<!-- readme:section experience -->
## 从一次心跳开始

例如静默 23:00–07:00、自 22:30 起每 60 分钟一次时，在 23:15 查看，下一次预计心跳是次日 07:30。

**保存作息不会自动开启心跳。** 心跳需要单独确认授权；它只产生内部节律事件，不唤醒 Agent、不调用模型、不发送消息。每次写入都先预览，由你确认。

<details>
<summary>旧截图：Soulheart 4.2.2 作息页（历史，合成数据）</summary>

![Soulheart 4.2.2 作息页的只读预测：23:00–07:00 静默，自 22:30 起每 60 分钟；18:46 时下一次预计心跳为 22:30](.github/assets/readme/soulheart-routine-preview.png)

截图来自 DSH 0.3.0-rc.5 与 Soulheart 4.2.2，仅作历史对照；当前行为以 4.17.0 用户指南为准。

</details>

<details>
<summary>旧截图：Soulheart 4.3.1 心情页（历史，合成数据）</summary>

![Soulheart 4.3.1 的 C 心情页：上下分区展示用户自述与 Agent 自身模拟状态，包含记录修订、衰减贡献和事件](.github/assets/readme/soulheart-mood-preview.png)

截图来自 DSH 0.3.0-rc.5 与 Soulheart 4.3.1，仅作历史对照；当前行为以 4.17.0 用户指南为准。

</details>

<!-- readme:section quickstart -->
## 第一次使用

### 在 DSH 里使用插件版

请先确认，你现在打开的是想接入心海的那条鱼的对话吗？如果养了多条鱼，请分别进入对应对话接入。插件已经安装过的话，我们先看看已有绑定，避免重复安装。要继续为当前这条鱼接入吗？

把 `<profile>` 换成你的 DSH 配置名称，运行首屏的安装命令。启用后侧栏出现 **Soulheart**，页头应显示 **正式版 · 4.17.0**（英文界面为 **Stable · 4.17.0**）。新用户可以先打开“开始”页，按场景或预设逐项选择；已有鱼的用户不必重新初始化，原有作息、已确认的人设与旧记录保留。升级、备份与回退见[4.17.0 用户指南](docs/4.17/4.17.0-user-guide.md)。

DSH 兼容范围为 **`^0.4.0-rc.1`**（0.3 系列不再接受）；0.4.0-rc.1 与 0.4.0-rc.2 有隔离验证记录，均为部分验证（Windows x64 的 Web/CLI 子集，rc.2 仅主链）。按版本的真实 Host/UI 验证范围与未验证项见 [4.17.0 验证记录](docs/4.17/4.17.0-verification.md)。

### 在 DSH 里使用文档版

把[完整配置提示词](docs/document-mode.md)交给 DSH，告诉它「保留已有设置，先给我看方案」。你会得到一份个人运行提示词与配置预览，无需安装 Soulheart 插件。**插件版是本项目的核心维护路径；文档版是可选使用形式，不承诺永久维护。** 两种用法的能力差异与验收边界见[双模式说明](docs/dual-modes.md)。长期加载和定时任务分别核实。

### 可选的本地文件工具

准备 Node.js 22 或更高版本；需要时下载 [v4.17.0 源码](https://github.com/Sleeping-EN/dsh-whale-soulheart/archive/refs/tags/v4.17.0.zip)，先在项目根目录安装唯一运行依赖（`npm install --omit=dev --ignore-scripts`），再执行：

```powershell
node scripts/document-mode.mjs init .\soulheart-demo.json
node scripts/document-mode.mjs read .\soulheart-demo.json
```

`read` 会读回并校验刚写入的状态。这些工具只管理本地文件，不启动 DSH 心跳。详见[本地工具](docs/local-tools.md)，不要提交私人状态文件。

<!-- readme:section capabilities -->
## 想从哪里开始

**实现阶段**：A、C、F、I 已实现；B、D、E、G、H、J 部分实现。实现阶段不等于启用、授权或正在运行；完整阶段、入口、默认值、授权与限制见 [A–J 模块状态](docs/a-h-module-status.md)。

**工作区与会话**：F、G、H、J、自主生活、B/D/E 等使用你明确确认的已登记工作区和必要会话；选择只是定位，不是授权，失效后需要重新确认。

### 界面、升级与工具加载

- **六个一级入口**：总览、总控台、日常生活、自主互动、记忆与成长、设置；旧页面 ID 保留在“全部入口”和当前组的二级页。简洁/专业模式与隐藏导航/卡片只是显示偏好，不会停掉活动或撤销授权。
- **总控台与集中授权**：当前个体、影响范围、运行状态、异常、待确认、一键暂停/恢复与许愿集中显示；个体与渠道、个体表达配置、配置模板和 Host 版本状态也在这里。一键暂停只覆盖当前视图可核实的 G 主动沟通、G 联系通道与匹配会话的 J 学习方向，不暂停安装级心跳；集中授权列出本地对象、用途、范围、期限、状态与撤销入口，G 策略仍在 G 页使用既有预览/确认。
- **升级沿用与备份恢复**：启动前保存一致性快照与安装标记，再打开数据库；没有可靠版本记录时标为 unknown，重复启动不重复导入或建任务。4.17 增加同步身份迁移 `individual-identity-v1`：只把旧视图唯一归属映射为渠道，归属不唯一时进入待确认，不自动绑定工作区访问记录，显式解绑不重绑；不会自动用旧快照覆盖新版数据。备份恢复页分开显示首次检查、最近检查和后台服务状态；启动失败保留模块与错误码，不能安全在线重试时提示重启 DSH 后回读。
- **更新与工具加载**：更新只通过 Host 正式插件管理能力，手动检查、预览、确认后执行；离线、超时、版本未知不称“已最新”。DSH 0.4 上 71 个原有工具进入按 Agent 的按需注册表，常驻仅 loader；加载不授予权限、不绕过审批或 `tools.restrict`。没有 `include` 的宿主保留全量回退。

### 多鱼总览与个体控制台

- **标签只是视图**：总览标签保存展示名称、头像、颜色、Emoji、排序、隐藏状态与自己的布局；每条视图只指向 Host 已核实的工作区/会话目标，不用名称、头像、目录或列表下标推断鱼。切换、隐藏、排序、移除都不改变任何后台授权或原任务目标。
- **命名与布局**：默认「总览-1」「总览-2」递增且旧号不重用；允许重名并在目录、切换与确认中显示编号、归属和稳定 ID；支持拖动与键盘前移/后移、固定首页、隐藏/恢复、移除与撤销，以及移除最后视图后的可恢复空态。同一条鱼可有工作、生活等多个视图，业务数据共用而布局独立；复制布局先预览，只复制允许的卡片标识、顺序与显示选项，不复制内容、缓存、身份、授权、任务或私有来源引用。
- **接入与纠正**：＋默认从已有个体接入；创建新个体只引导先在 DSH 建立，不造空壳鱼。接入页显示工作区、会话、Host 未提供可靠个体名的事实、目标标签、现有绑定与冲突；重复接入提供进入原总览、新建同鱼视图、重新绑定、取消四选一。误绑可预览并只重绑视图或仅解除视图目标，原资料、授权与任务留在原处并列出独立停止入口。
- **旧数据与失效**：旧布局原样保留并只读迁移；当前有效绑定对应的旧总览成为「总览-1」，其他旧布局保留为待选记录。失效视图保留名称、编号、顺序与布局，清空旧正文与临时状态，显示原因并等待重绑，不回退到另一条鱼。
- **许愿与边界**：公开列出的中英文固定模板可一句话新增、改名、排序、隐藏、恢复、调整卡片与复制布局；表单与许愿共用校验、预览与确认，解析失败保留输入。鱼只能经确认或可撤销预授权修改自己的展示项。未读数默认关闭，仅取获准计数；本版无可靠未读来源时显示不可用，不伪造 0，也不泄露正文、摘要或来源。

### 个体、渠道与表达偏好

- **个体与渠道**：每条鱼有持久个体 ID，与显示名分开；同一安装可有多个个体，同一工作区可有多条鱼和多个视图。会话渠道经预览与确认绑定，改绑需额外确认，解绑保留记录；重名以 ID 短后缀区分。渠道覆盖属于“个体 + 渠道”，改绑不继承旧值；v1 的无归属旧覆盖只展示、不生效，须预览并确认后认领或丢弃。
- **个体表达配置**：`individual-config.json` 按模块默认 → 已确认的个体设置 → 渠道覆盖解析并显示来源；只写入表达附加偏好，经 Host `systemPrompt.context` 仅注入当前绑定会话。暂停、解绑、清除或文件损坏时为空；不改 I 的人设来源，也不改授权、受众、投递资格、记忆或日记。
- **配置模板**：只复制一个已确认字段 `expression.preference`；保存、编辑、应用均先预览再确认，取消不写入；记录模板版本，后续编辑不静默改写已应用目标；不复制授权、受众、记忆、知识、任务、凭据、会话绑定或投递目标。
- **只读迁移影响**：重绑预览会列出原/新目标、保留或待确认项与须重授权项，并明确视图换绑不是个体迁移；不搬迁业务数据或自动重新授权。完整迁移向导未交付。

### 先让日常安稳下来

- **A 作息与心跳**：独立作息配置支持预览、确认保存与撤销；可选内部心跳默认关闭、单独授权并绑定宿主会话，只产生内部节律事件；在没有明确委托回调时可向 G 提供一次联系机会，不新建第二心跳或调度器。
- **C 心情**：用户自述与 Agent 自身模拟状态使用两本独立账本，互不写入；Agent 动态默认关闭，写入先预览再确认，旧 `rhythm.json.mood` 只标“主体未确认”且不迁移。
- **I 人设与表达**：只使用你选择并确认的人设来源、长期偏好与锁定段落，支持版本回滚与脱敏导出；确认后才通过 Host 挂接运行提示。

### 想留下计划、记录与回忆

- **B 梦与睡眠**：本地手动记录入睡、醒来、可选主观质量与梦境，可纠正、归档并准备仅本地分享草稿；不做睡眠监测，不自动生成梦。
- **D 小日子与日常计划**：创建分主体计划、兴趣与暂停，分别记录尝试、结果、模拟与人工确认；Agent 只留待确认提案，不自动执行。
- **E 纪念日**：为显式主体保存公历固定日、周年、满月、百日或自定义间隔与本地草稿；可选提醒只在 G 单独授权并显式开启日期来源时显示。
- **F 日记**：本地日记支持预览确认、修订、搜索、删除、导出、受众隔离与按受众过滤的定时回顾；自主草稿确认后才落账，不自动写入 H；可为条目保存受控的 H 来源引用，并在读取/导出时标注来源为最新、已纠正、已删除、不可用或未知。
- **H 记忆管理与长期理解**：本地 SQLite 记忆支持显式查询、独立授权、受控加强、保护性删除/恢复与旧副本导入；支持稳定人物与别名、显式主人/Agent 绑定、原话/主张、多视角、预览确认纠正与版本历史、陈旧合成抑制及来源/撤权失效；另支持旧记忆副本保留 origin/未知扩展/多时间与可解释权重映射、策略约束的自主候选与有依据加强、独立授权上下文、显式多提供者接管、开放档案与离线重建。自动注入、模型调用与主动投递默认关闭，完整知识库未接入，真实模型措辞、跨会话采样、真实上下文压缩与真实旧提供者探测尚未验证；接管不停用旧插件、不保证全局去重。
- **J 知识、按需核实与自主学习**：独立本地知识库支持受控导入、检索、原文核实、带出处的学习方向与笔记；默认不自动注入、不联网、不调用付费模型。

### 本地提醒与共同边界

- **G 主动联系**：主动联系默认关闭，须单独授权；可在插件内本地提醒中心显示已授权的 F 定时回顾、J 学习分享候选与 E 日期节点，也可通过 DSH 公共 Host Agent API 向已确认绑定的会话写入带插件来源的 user-role 上下文/回合触发的原生会话通知并唤醒目标 Agent。它不是助手回复或人类输入；`flush` 仅证明收件箱持久化，无已读回执、无撤回保证，目标回复仍需目标模型；普通分享/联系路径采用统一仲裁，明确委托的 F 定时回顾与到期 E 日期提醒使用独立 protected 用量；QQ、微信、飞书等外部通道不接入。
- **共同边界**：各模块保持自己的账本与授权；默认关闭的入口不会自动启用或授权；本版不新增 K 模块、第二调度器或全局业务数据账本。H-0/H-1 仍是包外研究原型，永久删除不会自动清除已有备份或已导出的副本，离线副本不能保证远程擦除；H/J 按个体共享保持关闭，跨鱼许愿、鱼主动申请与合并/拆分经负责人确认延期（保留原编号与设计，不计完成）；真实模型措辞、跨会话采样与真实上下文压缩尚未验证；实机范围与未验证项详见 [4.17.0 验证记录](docs/4.17/4.17.0-verification.md)。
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

感谢米若和他的鱼鱼（QQ 端）、鲸鲸（抖音端）。一次关于不同入口的交流，启发了心海 4.15.0 的多鱼总览与接入归属设计。

[读完整致谢](docs/credits.md) · [从第一版看起](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/CHANGELOG-archive-4.3.1-and-earlier.md) · [版本历史](CHANGELOG.md)

<!-- readme:section community -->
## 一起参与

[问题反馈](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose) · [交流讨论](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions) · [贡献指南](CONTRIBUTING.md) · [肉如麻的 B 站主页](https://space.bilibili.com/3546767008205600) · [抖音「爱睡觉」](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)

提交前请勿公开私人状态文件、任务 id、会话、截图或密钥。

**署名**：晟恩 — Project Planner；大肥鱼（DeepSeek Harness）— Co-creator & Frontend Developer；Lumen（OpenAI）— AI Technical Reviewer & Architecture Advisor。

[MIT License](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · Copyright © 2026 晟恩 · [完整署名与致谢](docs/credits.md)
