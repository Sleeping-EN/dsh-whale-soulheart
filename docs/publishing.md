# 发布指南（维护者）

首次公开发布 `3.1.0` 已于 2026-12-19 完成：GitHub 仓库、Discussions 与 npm 包均已建立。本指南适用于之后的补丁、次版本与主版本发布；以下以历史版本 `3.4.0` 为例。

版本号如何递增，见 [版本规则](versioning.md)。所有发布操作应由账号持有人确认后执行。

主页（`README.md` / `README.en.md`）的结构、双语同步、图片和版本入口，统一遵循 [README / GitHub 主页维护规范](maintenance/readme-style.md)。发布说明与候选版本也要遵循其中的版本与图片规则。

## 0. 准备版本

按本次变更更新以下文件：

- `package.json` 的 `version`；
- README.md 与 README.en.md 顶部的当前版本、Release/npm 入口与安装示例（按 [主页维护规范](maintenance/readme-style.md) 同步中英文）；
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
