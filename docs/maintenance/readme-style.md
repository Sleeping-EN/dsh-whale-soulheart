# README / GitHub 主页维护规范

本规范适用于 `README.md`、`README.en.md`、README 图片与 GitHub 主页素材。它也是日常更新和发布时的检查依据。文档只能写已交付且已核实的稳定能力；未发布候选不得写进稳定版摘要或安装入口。

## 每次更新先做什么

1. 先读本规范，再判断本次改动有没有用户可见的影响。
2. 没有用户可见变化时，README 可以零改动；仍然运行 `npm run check`。
3. 功能、兼容性、版本或入口有变化时，中英文 README 同步更新。不要只在一种语言里补内容。
4. 提交前运行 `npm run check`。其中包含 [README 结构检查](../../scripts/check-readme.mjs)、文档链接检查、版本入口检查、构建检查与测试。
5. 不要每发一版就在 README 顶部追加一段旧版介绍。完整版本历史放 [CHANGELOG](../../CHANGELOG.md) 与 Releases，技术细节放 `docs/`，教程放 Wiki。

发布流程固定为 **功能验收 → 正式化文案 → 最终打包 → 差异专项复审 → 发布**（见 [发布清单](../publishing.md)）。正式化文案只能在功能验收通过后、最终打包前进行；最终打包之后只做差异专项复审，不再改文案或重打包。

DSH 项目会话由仓库根 [AGENTS.md](../../AGENTS.md) 提示在编辑前读取本规范。没有 DSH 自动读取机制的环境仍须靠本规范和 `npm run check` 持续执行；检查通过与“内容正确”不是一回事。

## 固定主结构

两种语言的 README 使用同一组 HTML 注释标记。标记对读者不可见，供检查器识别；**下列顺序和数量不可变**。`identity` 块没有 `##` 标题，其余五块各有一个 `##` 标题。

| 顺序 | 章节标记 | 中文标题 | English title | 这一块必须说明 |
| --- | --- | --- | --- | --- |
| 1 | `readme:section identity` | `# Soulheart` | `# Soulheart` | 鲸鱼横幅、品牌标语、一行通俗介绍、语言切换、直接可见的安装命令、安装指南/Wiki/更新日志/致谢导航、当前公开稳定版入口、npm 与许可证 |
| 2 | `readme:section experience` | `## 从一次心跳开始` | `## Starting with one heartbeat` | 一个真实场景、一张或多张历史实机图（注明版本并折叠）、默认行为与授权边界 |
| 3 | `readme:section quickstart` | `## 第一次使用` | `## First steps` | 插件版、文档版与可选本地工具三条路径的前提、第一步、成功表现和完整指南；照顾新用户与已有鱼用户 |
| 4 | `readme:section capabilities` | `## 想从哪里开始` | `## Where to begin` | 与版本无关的能力摘要与边界、按需要分组的入口、A–J 模块状态 marker、路线/协议/文档/历史链接；不滚动累加版本历史 |
| 5 | `readme:section origin` | `## 最初的 600 字` | `## The first 600 characters` | 起源故事、Ethostella 与他的 Ethos、海星与小汐、完整 Credits 入口、最早的版本历史入口 |
| 6 | `readme:section community` | `## 一起参与` | `## Get involved` | Issues、Discussions、贡献指南、作者社区链接、MIT、版权与三角色署名 |

需要调整结构时，先说明理由，并在同一次变更里同时修改本规范、两种 README、[检查器](../../scripts/check-readme.mjs) 与 [贡献指南](../../CONTRIBUTING.md)；不要只在一个语言版本里试跑新结构。

## 每个区块的要点

### 1 项目标识

- 标题固定为 `# Soulheart`。鲸鱼横幅置于身份区最上方（保留原图，不重画）；其下保留品牌主标语。中文主标语固定为 **我希望每个用户的鱼鱼，都能拥有属于 TA 一个人的灵魂与心。**，英文对应 **I hope every user’s fish can have a soul and a heart that belong to them alone.**
- 标语后接一行非技术用户也能读懂的产品介绍，再列语言切换、安装指南、Wiki、更新日志、致谢，以及直接可见的安装命令。
- 顶部只保留**当前公开稳定版**一个正式入口：GitHub Release tag 链接、对应版本的 npm 链接、当前公开稳定版用户指南、Release Notes 与 MIT。不得堆叠历史版本介绍，也不得出现第二个 Release tag 链接。
- 候选期的安装命令、源码 zip、Release/npm、稳定入口与用户指南都仍指向当前公开稳定版；不得把候选包版本写成可安装/可下载的稳定版。候选说明只能放在身份区之外的独立块，而且不能写候选能力。
- 许可证链接要存在；页面中不要依赖外部图片或追踪资源。

### 2 实际体验

- 用具体场景说明一个真实行为，不要虚构 UI。无合适实机截图时保留文字例子，不要生成假界面。
- 插图必须有替代文本与简洁说明。截图使用合成数据，隐藏本机路径、账号、会话 ID、凭据和私人信息。
- 旧截图必须注明拍摄时的插件版本与“历史/合成数据”属性，并放进 `<details>`；折叠摘要中也要能看出旧版本。折叠内保留原生 Markdown 图片与有意义替代文本，折叠块前后留空行。
- 明确默认行为与授权边界：保存作息不等于启用心跳；心跳不自动发消息、不唤醒 Agent、不调用模型。

### 3 快速开始

- 插件版：写明把 `<profile>` 换成配置名、安装命令位置、启用后侧栏出现 Soulheart 与页头稳定版标记；写明已验证的 DSH 版本边界并链接当前公开稳定版用户指南。给新用户第一条路径，也给已有鱼用户“不重新初始化、按需逐项接入”的入口。
- 文档版（可选）：插件版是核心维护路径，文档版不承诺永久维护或功能对等。链接完整配置提示词与双模式说明；交给现有 DSH 阅读，先预览再确认，无需安装插件。
- 可选本地工具：写明 Node.js 版本、当前公开稳定版的源码下载、`init` / `read` 示例、成功时的读回表现，并链接本地工具文档。
- 不要把用户状态文件示例写成真实数据；提醒不要提交私人状态文件。

### 4 能力与路线

- 模块阶段统一用“规划 / 研究 / 部分实现 / 已实现”四阶段，并与 `protocol/modules.json` 同步。它是实现阶段，不等于已启用、已授权、已发布或正在运行。
- 稳定版首页只写当前公开稳定版已交付并核实的能力。候选能力、候选安装命令与候选下载入口不得写进稳定摘要或稳定承诺；需要说明候选状态时，使用独立的“开发状态”引用块（由检查器可识别的“尚未正式发布 / not yet published”措辞），并用 `<!-- candidate-status:start -->` / `<!-- candidate-status:end -->` 标记隔离，在正式化时整块删除并把摘要替换为正式版本能力。不要保留逐版本历史段。
- 必须使用**无版本号的能力摘要**替换旧段；候选期结束后只替换当前摘要，不累加旧版本段落。
- 能力按用户需要分组，可用 A–J 模块名；必须链接 [A–J 模块状态](../a-h-module-status.md)、[Roadmap](../../ROADMAP.md)、[开放协议](../../protocol/README.md) 与 [文档目录](../README.md)，并在块末保留 `<!-- soulheart:module-status:v1 ... -->` marker（A–J 与 manifest 一致）。
- 需要保留早期 3.x 指南链接时，明确标为历史资料，不用旧指南冒充当前插件能力。早期历史入口（“从第一版看起”）应指向 4.3.1 及更早的 CHANGELOG 归档或历史档案，不能用只含近期版本的主 CHANGELOG。
- 默认关闭、独立授权、数据边界与未验证项必须保留；精简只能删历史流水账，不能删当前限制。

### 5 起源与致谢

- 保留约 600 字起点与起源故事；保留 [Ethostella](https://github.com/Ethostella) 和他的 Ethos、[海星](https://github.com/Haixing-Xiaoxi)和小汐的致谢与姓名链接。
- 完整致谢进入 [Credits](../credits.md)（英文 [credits.en.md](../credits.en.md)）和对应发行说明，不在 README 里无限追加全文。
- 引用早期《心跳协议》原文前先确认公开许可与准确出处。未确认时用自己的话简述，不要伪装成逐字引文。不要把真实私聊、截图或个人信息放入致谢。

### 6 社区与许可

- 保留问题反馈、Discussions、贡献指南、作者社区链接、MIT、版权与三角色署名；并保留隐私提醒。
- 不得为了排版删除作者社区链接或改了名字的链接。

## 双语同步

- `README.md` 对应 `README.en.md`。两块都使用本规范表中的同一组章节标记，标记顺序完全一致。
- 中文标题与 English title 按上表映射；不要只改一个语言的标题。
- 英文自然改写，但保持姓名、品牌名、数字、版本、链接目标与能力边界一致。存在英文文档时使用英文入口（例如 `docs/4.13/4.13.0-user-guide.en.md`、`docs/credits.en.md`）；检查器会把 `.en.md` 与对应中文文档视为同一目标来比较链接集合。
- 任何必需的入口在两种语言中都要可达。旧横幅、旧截图或旧段落不是保留入口的替代品。

## 版本来源与发布同步

- **两个版本语义必须分开：**
  - `packageVersion` 是 `package.json.version`；当前包的 Release Notes、用户指南、验证记录、CHANGELOG 标题与 Wiki 源快照按它派生。
  - `publicStableVersion` 不手工写在 README 或新字段里；它由 `scripts/lib/release-info.mjs` 从 `docs/*/*-release-notes(.en).md` 的双语发布状态推导，是当前最高的 `released` 版本。
- **候选期：** 当前版本 Release Notes 为 candidate 时，README 的 Release/npm 入口、安装命令、源码 zip、安装指南与当前用户指南链接全部绑定 `publicStableVersion`；README 仍须包含检查器识别的候选“尚未发布”措辞，但不能把候选能力或候选下载入口写成稳定摘要。候选 Release Notes/指南仍按 `packageVersion` 校验并存在。缺失公开稳定版记录、状态不一致或候选版本不高于稳定版时，检查直接失败，不静默回退。
- **released：** 当前版本 Release Notes 为 released 时，README 所有稳定入口必须切换为 `packageVersion`，候选措辞必须清零；`check-readme.mjs`、`check-release-status.mjs` 与 `check-docs.mjs` 共用上述版本解析。正式化必须与 README/规范/检查器同一提交完成。
- 功能验收通过后、最终打包前，把对应版本的 Release Notes、用户指南、验证记录、README、docs 导航、Roadmap、模块状态与 Wiki 源快照正式化成发布文案并运行 released 模式检查；最终打包后只做差异专项复审，不再修改文案或重建 tar。GitHub Release、npm 与 tag 的公开链接在实际发布完成后核对。
- 当前指南、Release Notes、源码链接和安装命令继续由 `scripts/lib/release-info.mjs` 从优先级明确的版本派生；不得把 `docs/4.2/4.2.0-user-guide.md` 这类历史指南写成当前入口。历史手册保留原文件名仅作历史。
- 更新版本时同步 `package.json` / lock / 构建产物（按项目既有构建方式），并确认 `CHANGELOG`、README、版本说明与 `docs/README.md` 的表述不矛盾。历史发布的 tag、Release Notes 与 `v4.2.0` 旧指南文件名不要改写。
- 不要为了版本数字整齐改历史指南文件名（例如 `docs/4.2/4.2.0-user-guide.md` 保留原名）。正式发布前不得擅自推送、打标签、发布 npm/Release 或改 Wiki。
- GitHub 后台的 About、社交预览上传与仓库设置不属于 README 文件改动；只有获得单独授权才可执行。

## 插件详情、npm 元数据与模块状态一致性

- `locale/zh.json`、`locale/en.json` 的 `meta.description` 是 DSH 插件简介，必须与 `package.json.description`、README 当前能力和实际实现一致；`release:metadata:check` 要求中文简介逐字等于 package 描述，并检查英文简介与两份 README 的关键能力/边界词。不能继续使用与实现相反或已过时的说明。
- DSH 插件详情页不是 GitHub README 渲染器：它不完整渲染 README 的原始 HTML，相对链接/相对图片在详情页会被当作普通文本，且 npm 包不包含 `.github/assets/` 下的 README 品牌图。不要依赖 README fallback 作为插件详情。每个 locale 的 `meta.detail` 必须指向 `docs/DETAIL.zh.md` / `docs/DETAIL.md`；详情文档只有一行本地图片（图片在同一 `docs/` 目录、随 `docs` 一起进 npm 包、PNG/JPEG/WebP 且宿主单图上限内）。功能用法和边界写在 `meta.description`，不把链接堆到详情文档。详情图使用已批准的 Lumen 视觉；保留 `icon.png`（512×512）与侧栏爱心 `HEART_PATH`，不改用外部资源。
- 模块实现阶段唯一来源是 `protocol/modules.json` 的 `capabilityStage`（`planned` / `research` / `partial` / `implemented`）。Dashboard 从 manifest 读取阶段与模块摘要；A 的开启/授权/运行读取真实 Host 心跳，C 读取自身当前账本，F/G/H/I/J 及 B/D/E 的启用/授权/运行也各有实际映射，读不到状态显示未知或 attention，不推断为未启用。Dashboard 的授权字段是粗粒度摘要：H/J 等模块的真实 grants 以对应页面/服务记录为准，不能把 `per-action` 写成“无授权”。
- 每次模块交付同时更新：① `protocol/modules.json` 与 Dashboard（由 manifest 自动同步）；② `README.md` 与 `README.en.md` 的模块能力说明和 `<!-- soulheart:module-status:v1 … -->` marker；③ [docs/a-h-module-status.md](../a-h-module-status.md) 的连续 A–J 总表、逐模块详情与 marker；④ Wiki `Scope-and-Status` 页面及仓库里的当前同步快照 `docs/<major.minor>/wiki-scope-and-status.md`。四处 marker 必须与 manifest 一致；本文件、README、检查器与模块状态页使用同一 A–J 范围。本地 Wiki 检出可用 `npm run module:status:check -- --wiki <wiki-checkout>`（或 `SOULHEART_WIKI_DIR`）额外核对。
- `scripts/check-module-status.mjs` 还会解析唯一连续的三列模块总表，检查 A–J 顺序/唯一性/列数/阶段/非空能力与表外游离行，并检查每个模块小节的入口、默认、授权、限制四个标签。配套模板为仓库内的 `docs/maintenance/module-status-template.md`（是否随 npm 包分发另行决定；当前不放进包，因此不要在随包文档中用相对链接指向它）。
- `npm run release:metadata:check` 检查简介/README/Dashboard 文案、单图详情文档、`npm pack --dry-run --json` 的实际内容和图标；`npm run check` 已串联模块状态检查、发布元数据检查与既有全部检查。它们无网络、无第三方依赖（测试环境按项目依赖安装）。

## 图片与视觉规范

- 品牌方向：深海蓝底、青蓝线条、暖珊瑚色心跳点；横幅以鲸鱼轮廓和一条延伸的心跳线为主体，留出呼吸空间。品牌素材由 Lumen 统一设计提供；维护者负责位置、排版、真实截图与工程集成，不自行重画或替换品牌视觉。

- 当前交付素材与槽位：

  | 用途 | 仓库路径 | 尺寸 | 说明 |
  | --- | --- | --- | --- |
  | README 横幅 | `.github/assets/readme/soulheart-banner.png` | 1600 × 533 | 由 Lumen 的 2172 × 724 原稿等比缩放；保持完整鲸鱼尾鳍与心跳线，**不裁成 4:1**。1600 × 400 的建议如必须满足，需要 Lumen 重新出图。 |
  | GitHub Social Preview | `.github/assets/social/soulheart-social-preview.png` | 1280 × 640 | 由 Lumen 的 1774 × 887 原稿等比缩放；上传后台另行授权。 |
  | 项目图标 | `icon.png` | 512 × 512 RGBA PNG | Lumen 透明 Logo 缩图，192149 bytes，小于 DSH 图标 256 KiB 上限。`package.json` 的 `./icon` 与 `files` 指向它；旧 `icon.svg` 存档在 `.github/assets/brand/soulheart-icon-4.2.2.svg`。 |
  | 实机截图（历史） | `.github/assets/readme/soulheart-routine-preview.png` | 944 × 388 | DSH 0.3.0-rc.5 + Soulheart 4.2.2 的“作息”只读预测；合成数据，已裁掉路径/会话区域。README 中以版本标注并折叠。 |
  | C 心情实机截图（历史） | `.github/assets/readme/soulheart-mood-preview.png` | 944 × 740 | 隔离 DSH 0.3.0-rc.5 + Soulheart 4.3.1 候选时期的 C 心情页；合成数据，已裁掉浏览器外框、侧栏和路径/会话区域。README 中以版本标注并折叠。 |

- 以上 `.github/assets/` 下的图片供 GitHub 主页使用，不在 npm 发布白名单内；`icon.png` 是运行时图标，必须在 `files` 中。插件详情页另用 `docs/DETAIL*.md` 引用的 `docs/` 单图（它必须在 npm 包内）。每次增删 README/详情图片后运行 `npm pack --dry-run --json`，确认 GitHub README 图片未被误带进包、详情图已随包且运行时图标仍在；不要删除原有鲸鱼 Logo 和侧栏爱心图标。新增 README 图片还必须同步 `scripts/check-package-docs.mjs` 的允许清单与 `tests/package-docs.test.mjs` 的图片计数。
- 所有插图用原生 Markdown 图片语法，写有意义的中文/英文替代文本。避免自定义 CSS、脚本、外部追踪图、热链和不必要徽章；不依赖 GitHub 之外的渲染服务。历史截图折叠使用 GitHub 可渲染的 `<details>`/`<summary>`，不要用伪 UI 或新生成的“旧版本”截图。
- 截图必须来自真实 UI；示例值用合成数据，不含本机路径、账号、会话、凭据或私人信息。裁切与隐私处理在对应说明中写清楚；不能伪造 UI。
- 新图或改图后检查浅色、深色和窄屏（约 390px 宽）下的可读性，并确认图片没有横向溢出。若只改了文案而不碰图，可复用已有视觉检查记录；若换图，必须重新检查。

## 检查与演练

- 本地：`npm run readme:check`（单独运行）或 `npm run check`（全部检查）。CI 的 `release-readiness-ci.yml` 已运行 `npm run check`，因此 README 结构检查随它进入 Linux 与 Windows CI。
- 检查器读取 `package.json.version`、双语 Release Notes 状态与两种 README，检查：六个标记的数量与顺序、H1/五个 H2 标题与双语映射、公开稳定版入口、唯一 Release/npm 链接、安装示例/源码 zip 版本、必需入口链接、图片存在/非空替代文本、双语链接集合一致；并持续由 `check-docs.mjs` 检查文档链接、JSON、CHANGELOG 与当前面文档的版本标签链接，由 `check-release-status.mjs` 检查候选/released 阶段。候选时 README 稳定入口绑定公开稳定版，released 时绑定包版本。
- README 质量检查（`scripts/lib/readme-quality.mjs`）限制滚动历史：任何以加粗旧版本号开头的段落都会失败；正文段落可见字符上限为中文 600、英文 1200。它先剥离代码围栏、HTML 注释、行内代码、图片、链接目标与裸 URL，再按段落/列表项/引用块计数。版本标签检查只处理“单一版本号 + 文档类型”开头的 Markdown 链接标签；多版本引用、外部 URL、代码块与裸链不纳入。**它抓不住语义正确但上下文错误的引用**（例如 4.9 段落链接到 4.10 Release Notes）；这类错误靠“不写滚动版本段”、人工审读与源文档核对。不要把这些启发式当作完整内容校验，也不要为提高通过率而扩大其误报面。
- 反例演练应在临时副本上做，可用 `node scripts/check-readme.mjs --root <临时副本>`，不要修改真实发布记录或历史版本。应分别模拟：缺少致谢入口、英文版本落后、章节错序、历史版本段落、超长段落、版本标签错链、候选措辞与稳定版入口错误；确认先失败、修正后通过，再把临时版本号改成候选并确认仅版本数据变化即可重新通过。
- 检查只证明结构，不证明翻译质量、事实准确、品牌图获许可或截图隐私。需要人工复核，不能因为“检查通过”就省略这些判断。

## 变更本规范

本规范、`AGENTS.md`、README 双语、`scripts/check-readme.mjs`、`scripts/check-release-status.mjs`、`scripts/check-docs.mjs`、`scripts/lib/release-info.mjs`、`CONTRIBUTING.md` 与 `docs/publishing.md` 是同一套维护约定。结构、必需入口、版本模型或图片规则改变时请一起更新并说明理由；不要只改校验或只改一个语言。
