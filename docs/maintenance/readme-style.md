# README / GitHub 主页维护规范

本规范适用于 `README.md`、`README.en.md`、README 图片与 GitHub 主页素材。它也是日常更新和发布时的检查依据。

## 每次更新先做什么

1. 先读本规范，再判断本次改动有没有用户可见的影响。
2. 没有用户可见变化时，README 可以零改动；仍然运行 `npm run check`。
3. 功能、兼容性、版本或入口有变化时，中英文 README 同步更新。不要只在一种语言里补内容。
4. 提交前运行 `npm run check`。其中包含 [README 结构检查](../../scripts/check-readme.mjs)、文档链接检查、构建检查与测试。
5. 不要每发一版就在 README 顶部追加一段旧版介绍。完整版本历史放 [CHANGELOG](../../CHANGELOG.md) 与 Releases，技术细节放 `docs/`，教程放 Wiki。

发布流程固定为 **功能验收 → 正式化文案 → 最终打包 → 差异专项复审 → 发布**（见 [发布清单](../publishing.md)）。正式化文案只能在功能验收通过后、最终打包前进行；最终打包之后只做差异专项复审，不再改文案或重打包。

DSH 项目会话由仓库根 [AGENTS.md](../../AGENTS.md) 提示在编辑前读取本规范。没有 DSH 自动读取机制的环境仍须靠本规范和 `npm run check` 持续执行；检查通过与“内容正确”不是一回事。

## 固定主结构

两种语言的 README 使用同一组 HTML 注释标记。标记对读者不可见，供检查器识别；**下列顺序和数量不可变**。`identity` 块没有 `##` 标题，其余五块各有一个 `##` 标题。

| 顺序 | 章节标记 | 中文标题 | English title | 这一块必须说明 |
| --- | --- | --- | --- | --- |
| 1 | `readme:section identity` | `# Soulheart` | `# Soulheart` | 项目标识、短标语、语言切换、安装指南与 Wiki 导航、一段产品说明、当前版本、npm、许可证 |
| 2 | `readme:section experience` | `## 从一次心跳开始` | `## Starting with one heartbeat` | 一个真实场景、一张可读的实机图、默认行为与授权边界 |
| 3 | `readme:section quickstart` | `## 选一种方式开始` | `## Choose how to begin` | DSH 原生插件与 DSH 长提示词文档两条路径的前提、第一步、成功表现和完整指南 |
| 4 | `readme:section capabilities` | `## 今天能做什么，接下来想做什么` | `## What works today, and what comes next` | 已可用、部分可用、研究/实验、规划分开写；链接模块状态、路线、协议与文档目录 |
| 5 | `readme:section origin` | `## 最初的 600 字` | `## The first 600 characters` | 起源故事、Ethostella 与他的 Ethos、海星与小汐、完整 Credits 入口 |
| 6 | `readme:section community` | `## 一起参与` | `## Get involved` | Issues、Discussions、贡献指南、作者社区链接、MIT 与署名 |

需要调整结构时，先说明理由，并在同一次变更里同时修改本规范、两种 README、[检查器](../../scripts/check-readme.mjs) 与 [贡献指南](../../CONTRIBUTING.md)；不要只在一个语言版本里试跑新结构。

## 每个区块的要点

### 1 项目标识

- 标题固定为 `# Soulheart`。短标语使用品牌主标语；顶部只保留**当前版本**一个正式版本入口，不能把多个历史版本介绍堆在这里。
- 语言切换、安装指南、Wiki、更新日志、致谢入口放在顶部附近，直接可点。
- 写一段非技术用户也能读懂的产品说明；当前版本链接和 npm 链接必须对应 `package.json` 的版本。许可证链接要存在。

### 2 实际体验

- 用具体场景说明一个真实行为，不要虚构 UI。无合适实机截图时保留文字例子，不要生成假界面。
- 插图必须有替代文本与简洁说明。截图使用合成数据，隐藏本机路径、账号、会话 ID、凭据和私人信息。
- 明确默认行为与授权边界：保存作息不等于启用心跳；心跳不自动发消息、不唤醒 Agent、不调用模型。

### 3 快速开始

- DSH 路径：写明 Windows 已验证的 DSH 版本；安装示例必须使用当前版本；说明启用后侧栏会出现 Soulheart、在“数据源”选择或创建文件，并链接完整指南。
- 文档路径（可选）：插件版是核心维护路径，文档版不承诺永久维护或功能对等。交给现有 DSH 阅读 → 按需预览 → 确认 → 验证；无需安装插件。
- 可选本地工具：写明 Node.js 版本、当前版本的源码下载、`init` / `read` 示例、成功时的读回表现，并链接 Document Mode 文档。
- 不要把用户状态文件示例写成真实数据；提醒不要提交私人状态文件。

### 4 能力与路线

- 模块阶段统一用“规划 / 研究 / 部分实现 / 已实现”四阶段，并与 `protocol/modules.json` 同步。它是实现阶段，不等于已发布或已授权：候选期按 `package.json` 的当前版本写“<version> 候选已实现，尚未正式发布”并保留当前边界，正式发布后再按实际发布状态更新；研究原型不是已发布功能；不要沿用未核实的旧能力描述。
- 必须链接 [A–H 模块状态](../a-h-module-status.md)、[Roadmap](../../ROADMAP.md)、[开放协议](../../protocol/README.md) 与 [文档目录](../README.md)。
- 需要保留早期 3.x 指南链接时，明确标为历史资料，不用旧指南冒充当前插件能力。

### 5 起源与致谢

- 保留约 600 字起点与起源故事；保留 [Ethostella](https://github.com/Ethostella) 和他的 Ethos、[海星](https://github.com/Haixing-Xiaoxi)和小汐的致谢与姓名链接。
- 完整致谢进入 [Credits](../credits.md)（英文 [credits.en.md](../credits.en.md)）和对应发行说明，不在 README 里无限追加全文。
- 引用早期《心跳协议》原文前先确认公开许可与准确出处。未确认时用自己的话简述，不要伪装成逐字引文。不要把真实私聊、截图或个人信息放入致谢。

### 6 社区与许可

- 保留问题反馈、Discussions、贡献指南、作者社区链接、MIT 与版权署名；并保留隐私提醒。
- 不得为了排版删除作者社区链接或改了名字的链接。

## 双语同步

- `README.md` 对应 `README.en.md`。两块都使用本规范表中的同一组章节标记，标记顺序完全一致。
- 中文标题与 English title 按上表映射；不要只改一个语言的标题。
- 英文自然改写，但保持姓名、品牌名、数字、版本、链接目标与能力边界一致。存在英文文档时使用英文入口（例如 `docs/4.3/4.3.1-user-guide.en.md`、`docs/credits.en.md`）；检查器会把 `.en.md` 与对应中文文档视为同一目标来比较链接集合。
- 任何必需的入口在两种语言中都要可达。旧横幅、旧截图或旧段落不是保留入口的替代品。

## 版本来源与发布同步

- 唯一版本来源是 `package.json` 的 `version`；`CHANGELOG.md` 的最新标题必须与它一致（现有 `scripts/check-docs.mjs` 已保护这一点）。
- README 的中英文顶部都包含当前版本 GitHub Release 链接、对应的版本化 npm 链接、同一版本号的安装示例，以及同版本源码 zip 链接。顶部身份区只放当前版本，不能出现第二个 Release 链接。
- 功能验收通过后、最终打包前，把 `docs/<major.minor>/<version>-release-notes.md`、`docs/<major.minor>/<version>-user-guide.md` 与对应 `.en.md` 正式化成当前正式发布文案并运行 released 模式检查；最终打包后只做差异专项复审，不再修改文案或重建 tar。GitHub Release、npm 与 tag 的公开链接在发布实际完成后核对。
- 当前用户指南、Release Notes、Release/npm/源码链接和安装命令统一由 `scripts/lib/release-info.mjs` 从 `package.json.version` 派生；`check-readme.mjs` 与 `check-release-status.mjs` 使用这些派生值。不得把 `docs/4.2/4.2.0-user-guide.md` 这类历史指南写成当前入口，旧版本手册保留原文件名仅作历史。
- 更新版本时同步 `package.json` / lock / 构建产物（按项目既有构建方式），并确认 `CHANGELOG`、README、版本说明与 `docs/README.md` 的表述不矛盾。历史发布的 tag、Release Notes 与 `v4.2.0` 旧指南文件名不要改写。
- 不要为了版本数字整齐改历史指南文件名（例如 `docs/4.2/4.2.0-user-guide.md` 保留原名）。正式发布前不得擅自推送、打标签、发布 npm/Release 或改 Wiki。
- GitHub 后台的 About、社交预览上传与仓库设置不属于 README 文件改动；只有获得单独授权才可执行。

## 插件详情、npm 元数据与模块状态一致性

- `locale/zh.json`、`locale/en.json` 的 `meta.description` 是 DSH 插件简介，必须与 `package.json.description`、README 当前能力和实际实现一致；`release:metadata:check` 要求中文简介逐字等于 package 描述，并检查英文简介与两份 README 的关键能力/边界词。不要继续使用“心跳只读”“未接入全部模块”等未经实现核实的旧说明。
- DSH 插件详情页不是 GitHub README 渲染器：它不完整渲染 README 的原始 HTML，相对链接/相对图片在详情页会被当作普通文本，且 npm 包不包含 `.github/assets/` 下的 README 品牌图。不要依赖 README fallback 作为插件详情。每个 locale 的 `meta.detail` 必须指向 `docs/DETAIL.zh.md` / `docs/DETAIL.md`；详情文档只有一行本地图片（图片在同一 `docs/` 目录、随 `docs` 一起进 npm 包、PNG/JPEG/WebP 且宿主单图上限内）。功能用法和边界写在 `meta.description`，不把链接堆到详情文档。详情图使用已批准的 Lumen 视觉；保留 `icon.png`（512×512）与侧栏爱心 `HEART_PATH`，不改用外部资源。
- 模块实现阶段唯一来源是 `protocol/modules.json` 的 `capabilityStage`（`planned` / `research` / `partial` / `implemented`），摘要也要描述当前实现，不能复用早期手动协议。Dashboard 从 manifest 读取阶段；A 的开启/授权/运行读取真实 Host 心跳，C 读取自身当前账本；读不到状态显示未知，不推断为未启用。
- 每次模块交付同时更新：① `protocol/modules.json` 与 Dashboard（由 manifest 自动同步）；② `README.md` 与 `README.en.md` 的模块能力说明和 `<!-- soulheart:module-status:v1 … -->` marker；③ [docs/a-h-module-status.md](../a-h-module-status.md) 的表格与 marker；④ Wiki `Scope-and-Status` 页面及仓库里的当前同步快照 [docs/4.13/wiki-scope-and-status.md](../4.13/wiki-scope-and-status.md)。四处 marker 必须与 manifest 一致；本地 Wiki 检出可用 `npm run module:status:check -- --wiki <wiki-checkout>`（或 `SOULHEART_WIKI_DIR`）额外核对。
- `npm run release:metadata:check` 检查简介/README/Dashboard 文案、单图详情文档、`npm pack --dry-run --json` 的实际内容和图标；`npm run check` 已串联模块状态检查、发布元数据检查与既有全部检查。它们无网络、无第三方依赖。

## 图片与视觉规范

- 品牌方向：深海蓝底、青蓝线条、暖珊瑚色心跳点；横幅以鲸鱼轮廓和一条延伸的心跳线为主体，留出呼吸空间。品牌素材由 Lumen 统一设计提供；维护者负责位置、排版、真实截图与工程集成，不自行重画或替换品牌视觉。
- 当前交付素材与槽位：

  | 用途 | 仓库路径 | 尺寸 | 说明 |
  | --- | --- | --- | --- |
  | README 横幅 | `.github/assets/readme/soulheart-banner.png` | 1600 × 533 | 由 Lumen 的 2172 × 724 原稿等比缩放；保持完整鲸鱼尾鳍与心跳线，**不裁成 4:1**。1600 × 400 的建议如必须满足，需要 Lumen 重新出图。 |
  | GitHub Social Preview | `.github/assets/social/soulheart-social-preview.png` | 1280 × 640 | 由 Lumen 的 1774 × 887 原稿等比缩放；上传后台另行授权。 |
  | 项目图标 | `icon.png` | 512 × 512 RGBA PNG | Lumen 透明 Logo 缩图，192149 bytes，小于 DSH 图标 256 KiB 上限。`package.json` 的 `./icon` 与 `files` 指向它；旧 `icon.svg` 存档在 `.github/assets/brand/soulheart-icon-4.2.2.svg`。 |
  | 实机截图 | `.github/assets/readme/soulheart-routine-preview.png` | 944 × 388 | DSH 0.3.0-rc.5 + Soulheart 4.2.2 的“作息”只读预测；合成数据，已裁掉路径/会话区域。 |
  | C 心情实机截图 | `.github/assets/readme/soulheart-mood-preview.png` | 944 × 740 | 隔离 DSH 0.3.0-rc.5 + Soulheart 4.3.1 候选的 C 心情页；合成数据（两条用户自述、Agent 自身事件与衰减贡献），已裁掉浏览器外框、侧栏和路径/会话区域。 |

- 以上 `.github/assets/` 下的图片供 GitHub 主页使用，不在 npm 发布白名单内；`icon.png` 是运行时图标，必须在 `files` 中。插件详情页另用 `docs/DETAIL*.md` 引用的 `docs/` 单图（它必须在 npm 包内）。每次增删 README/详情图片后运行 `npm pack --dry-run --json`，确认 GitHub README 图片未被误带进包、详情图已随包且运行时图标仍在；不要删除原有鲸鱼 Logo 和侧栏爱心图标。
- 所有插图用原生 Markdown 图片语法，写有意义的中文/英文替代文本。避免自定义 CSS、脚本、外部追踪图、热链和不必要徽章；不依赖 GitHub 之外的渲染服务。
- 截图必须来自真实 UI；示例值用合成数据，不含本机路径、账号、会话、凭据或私人信息。裁切与隐私处理在对应说明中写清楚；不能伪造 UI。
- 新图或改图后检查浅色、深色和窄屏（约 390px 宽）下的可读性，并确认图片没有横向溢出。若只改了文案而不碰图，可复用已有视觉检查记录；若换图，必须重新检查。

## 检查与演练

- 本地：`npm run readme:check`（单独运行）或 `npm run check`（全部检查）。CI 的 `release-readiness-ci.yml` 已运行 `npm run check`，因此 README 结构检查随它进入 Linux 与 Windows CI。
- 检查器读取 `package.json.version` 与两种 README，检查：六个标记的数量与顺序、H1/五个 H2 标题与双语映射、顶部唯一版本与 npm 链接、安装示例/源码 zip 版本、必需入口链接、图片存在/非空替代文本、双语链接集合一致；并继续由既有 `check-docs.mjs` 检查文档链接、JSON 与 CHANGELOG。
- 反例演练应在临时副本上做，可用 `node scripts/check-readme.mjs --root <临时副本>`，不要修改真实发布记录或历史版本。应分别模拟：缺少致谢入口、英文版本落后、章节错序；确认先失败、修正后通过，再把临时版本号改成另一个版本并确认仅需替换版本数据即可重新通过。
- 检查只证明结构，不证明翻译质量、事实准确、品牌图获许可或截图隐私。需要人工复核，不能因为“检查通过”就省略这些判断。

## 变更本规范

本规范、`AGENTS.md`、README 双语、`scripts/check-readme.mjs`、`CONTRIBUTING.md` 与 `docs/publishing.md` 是同一套维护约定。结构、必需入口或图片规则改变时请一起更新并说明理由；不要只改校验或只改一个语言。
