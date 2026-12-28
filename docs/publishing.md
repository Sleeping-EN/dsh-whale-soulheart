# 发布指南（维护者）

首次公开发布 `3.1.0` 已于 2026-12-19 完成：GitHub 仓库、Discussions 与 npm 包均已建立。本指南适用于之后的补丁、次版本与主版本发布；以下以历史版本 `3.4.0` 为例。

版本号如何递增，见 [版本规则](versioning.md)。所有发布操作应由账号持有人确认后执行。

主页（`README.md` / `README.en.md`）的结构、双语同步、图片和版本入口，统一遵循 [README / GitHub 主页维护规范](maintenance/readme-style.md)。发布说明与候选版本也要遵循其中的版本与图片规则。

## 固定发布流程（自 4.7.1 起）

发布顺序固定为：

**功能验收 → 正式化文案 → 最终打包 → 差异专项复审 → 发布**

不得跳步、换序，也不得在差异专项复审通过后修改文件、重建或替换同一版本的 tar。

1. **功能验收**：对候选实现与修复做功能、行为、可靠性和隔离验证，记录被验收的提交、差异与证据。未通过不得进入正式化文案。通过之后只在功能范围内修复，不再夹带新的状态/文案改动。
2. **正式化文案**：功能验收通过后，将 README、Release Notes、用户指南、验证记录、docs 导航、ROADMAP、模块状态、CHANGELOG、Locale 描述与 Wiki 源快照切换为当前正式状态并清除当前入口的候选措辞；按 `package.json` 重建 client（`RELEASE_STAGE` 由 Release Notes 状态判定），运行 released 模式的 `npm run check`。这一步只允许发布状态、版本入口、说明及其触发的构建变化，不改变运行时行为。
3. **最终打包**：只在正式化提交上执行 `npm pack` 与 `npm publish --dry-run`，记录提交、文件数、字节数和 SHA-256，并生成「已验收候选 → 正式化提交」的差异清单。这份 tgz 是唯一被复审、也是下一步被发布的制品。
4. **差异专项复审**：复审对象是第 2 步相对第 1 步的差异、以及第 3 步最终 tar 的身份（提交、文件数、SHA-256、白名单与测试）。只确认没有隐藏运行时变化、正式化文案/状态/版本入口一致、最终包对应正式化提交；已通过的功能验收不重审。未通过则回到对应步骤修复并重新打包。复审通过后锁定提交和 tar，之后不得再改或重建。
5. **发布**：取得明确的发布许可且差异专项复审通过后，才执行 push、tag、npm publish 与 GitHub Release。发布必须使用第 3 步锁定的同一提交与同一 tar（不重打包）；随后按「发布后核对」验证 registry、资产摘要、CI 与全新隔离安装。

下面的操作步骤是实现这五步的细节；如与本节的顺序冲突，以本节为准。

### 当前版本入口检查（4.3.1 发布的教训）

- 发布资料（当前包的指南、Release Notes、源码链接、安装命令与版本化 Release/npm 地址）继续由 `package.json.version` 经 `scripts/lib/release-info.mjs` 派生。README 的公开稳定入口另由同一库从双语 Release Notes 的 `released` 状态解析 `publicStableVersion`：候选期 README 的 Release/npm、安装命令、源码 zip、安装指南与当前稳定版指南链接都绑定该公开稳定版；正式化后才切换到包版本。不要把旧版用户指南（如 `docs/4.2/4.2.0-user-guide.md`）写进 README 或当前入口检查器。旧指南仍保留原名，但明确标为历史资料。
- 历史记录与当前入口分开维护：不要全局替换旧版本号、旧 Release Notes、已发布 tag 或旧用户指南；只改当前版本入口，同时新增当前版双语文档。
- 候选与正式状态使用同一版 Release Notes 的中英状态，并由 `scripts/check-readme.mjs`、`scripts/check-release-status.mjs` / `npm run check` 校验。**正式化文案必须是功能验收后的独立一步（见上面的固定流程第 2 步），而且必须在最终打包之前完成**：把当前 README 的稳定入口切到包版本、清除当前入口的候选措辞，并同步用户指南、Release Notes、docs 导航、ROADMAP、模块状态和 Wiki 源快照，再跑 released 模式的全量检查；候选期的通过不代表 released 模式通过。候选缺少公开稳定版记录时检查必须失败，不得静默回退。
- 每次改版本入口检查，都新增反向测试：旧安装命令、旧源码 zip、错误的当前指南链接、候选 README 误装包版本、候选 README 误链候选指南、released 后仍用旧稳定入口、正式发布后仍残留候选措辞。测试用临时 fixture，不修改真实发布记录。
- 发布候选用独立的 `DSH_HOME`、全新 profile 和空 workspace 从 README 当前入口 → 当前用户指南 → 候选 tar 走一遍新用户流程：安装、初始化、C 用户自述新增/预览/确认、Agent 动态开关；只使用合成数据并核对磁盘回读。
- 正式发布后先用 GitHub API/publish 结果和 npm registry 复核 main、annotated tag、Release（非草稿）、附件 SHA-256、npm latest 与 tarball SHA-256，并等待 main CI 的 Linux/Windows 全部成功；再用全新隔离 profile 从公开 npm 版本安装并核对文件/功能。Wiki 导航和 Scope 快照也要在发布后同步公开版本。
- 任何检查器如果重写已发布状态，都需要在正式化提交上再次运行 `npm run check`、重新打包并核对最终 tar 的 SHA-256；不要复用候选期的 tar 哈希作为已发布哈希。

## 0. 准备版本

按本次变更更新以下文件：

- `package.json` 的 `version`；
- `README.md` 与 `README.en.md` 的公开稳定入口：候选期保持上一公开稳定版，正式化时才切换到包版本（按 [主页维护规范](maintenance/readme-style.md) 同步中英文）；
- `docs/README.md`、`docs/versioning.md` 等文档中的当前版本；
- [CHANGELOG.md](../CHANGELOG.md)：将 `[Unreleased]` 的内容归入新版本标题与日期；若该节为空，按本次实际变更填写。

补丁版本用于向后兼容的修复与不改变约定的文档修订；新增可安装插件能力属于次版本。本次 `3.4.0` 添加 Phase 1.5 的只读真实状态服务、受控 Host→Client 接口、心跳查询与 Dashboard 状态展示，没有改动 A–H 的文档约定。

在 PowerShell 中进入仓库后执行：

```powershell
cd "<本仓库所在目录>\soulheart"
npm run check
npm pack --dry-run
```

确认：

- `npm run check` 通过；
- 主页规范检查通过（已包含在 `npm run check`；也可单独运行 `npm run readme:check`）；
- 打包清单与版本号正确；
- 没有真实 `rhythm.json`、任务 id、聊天记录、密钥、私人日记或截图进入仓库与包内。

## 1. 提交并推送

```powershell
git add .
git commit -m "feat: release 3.4.0 state and heartbeat read-only"
git push origin main
```

提交前可用 `git status` 核对已修改文件。不要将未确认的本机文件加入提交。

## 2. 发布 npm

先确认登录状态；若未登录，使用浏览器流程重新登录：

```powershell
npm whoami
# 仅在未登录时：
npm login --auth-type=web
```

npm 要求发布时完成 2FA 验证。**请在交互式 PowerShell 中运行 `npm publish`**，浏览器会打开验证页面，由账号持有人使用安全密钥或 Windows Hello 完成确认：

```powershell
npm publish
```

若终端提示 `EOTP`，请按其中的提示在浏览器完成验证；不要把验证码或恢复码发到公开页面或聊天中。

发布成功后，npm 可能先显示 `0.0.0-stage` 临时占位，并提示「package is being processed」。这是处理中的占位，不是最终版本；等待片刻后检查：

```powershell
npm view dsh-whale-soulheart version
npm view dsh-whale-soulheart dist.tarball dist.fileCount
```

预期 `latest` 与 `version` 均为 `3.4.0`。也可访问 <https://www.npmjs.com/package/dsh-whale-soulheart> 核对包页面。若数量与预期不符，不要用同一版本重发；先排查打包内容。

## 3. 推送标签与 GitHub Release

先创建并推送带注释的标签：

```powershell
git tag -a v3.4.0 -m "Soulheart 3.4.0"
git push origin v3.4.0
```

随后在 GitHub 仓库页面右侧点击 **Releases** → **Draft a new release**：

1. **Choose a tag** 选择 `v3.4.0`；
2. **Release title** 填写 `Soulheart 3.4.0`；
3. 正文从 [CHANGELOG.md](../CHANGELOG.md) 的 `[3.4.0]` 一节复制；
4. 确认无误后点击 **Publish release**。

Git 标签沿用 `v` 前缀，例如 `v3.4.0`；npm 包版本写作 `3.4.0`。自 3.4.0 起，Release 标题不再附带 `V3.x` 展示简称。

## 4. 发布后核对

- GitHub 的 Release 不是草稿，标签指向本次发布提交；
- npm 的 `latest` 已指向 `3.4.0`，版本、许可证、仓库链接与文件数正确；
- README 中的 B 站、抖音等外部链接可访问，并确实对应维护者账号；
- 未改动已发布的 `v3.1.0` 标签或 npm 包内容。

后续若继续修订，应按 [版本规则](versioning.md) 记录到 `[Unreleased]`，再随新的版本号发布。不要移动已发布的标签，也不要用同一版本号重发 npm 包。

## 参考文档

- [npm publish](https://docs.npmjs.com/cli/v11/commands/npm-publish)
- [npm 的 2FA 与发布要求](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/)
- [创建 GitHub Release](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
- [Git 标签](https://git-scm.com/book/en/v2/Git-Basics-Tagging)
