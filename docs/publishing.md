# 发布指南（维护者）

本指南说明如何创建 GitHub 仓库、推送文件、启用 Discussions、发布 npm 包，以及完成版本标签与 Release。**以下操作会公开内容**，请由账号持有人本人在确认最终文稿、名称、版本与许可证后执行。

当前发布参数：项目名与 npm 包名 `dsh-whale-soulheart`，版本 `3.1.0`，许可证 MIT，版权人晟恩。仓库当前为文档协议包，不含可执行插件代码；README 与 `package.json` 已如实说明这一点。

## 0. 发布前检查

在 PowerShell 中进入本仓库目录：

```powershell
cd "<本仓库所在目录>\soulheart"
npm run check
npm pack --dry-run
```

请确认：

- `npm run check` 通过；
- `npm pack --dry-run` 的打包清单正确，其中不包含 `.docx`、真实状态文件或其他本机资料；
- 仓库中不包含真实的 `rhythm.json`、任务 id、聊天记录、密钥、私人日记或截图；
- `package.json` 中的 `name` 为 `dsh-whale-soulheart`，`version` 为 `3.1.0`，`license` 为 `MIT`；
- README 中的当前版本、CHANGELOG 最新版本与 `package.json` 一致；
- 已在 GitHub 与 npm 再次确认名称可用。2026-12-19 的核验结果为：GitHub 站内搜索 0 条、目标仓库 404、npm registry 404；发布前应再次确认。

名称可用性仅代表当时的查询结果，并不表示已被预留。发布前可再次访问：

- GitHub 搜索：<https://github.com/search?q=dsh-whale-soulheart+in%3Aname&type=repositories>
- npm 包页面：<https://www.npmjs.com/package/dsh-whale-soulheart>

## 1. 创建 GitHub 仓库并推送

### 在网页上创建

1. 登录 GitHub，点击页面右上角的 **+**，选择 **New repository**。
2. **Owner** 选择 `Sleeping-EN`，**Repository name** 填写 `dsh-whale-soulheart`。
3. **Description** 可填写：`Soulheart：面向 DeepSeek Harness 中 AI 的陪伴与成长框架（当前为文档协议）`。
4. 可见性选择 **Public**。
5. 下方的 **Add a README file**、**.gitignore** 与 **Choose a license** 均**不要勾选**；本目录已包含这些文件，勾选会产生额外合并。
6. 点击 **Create repository**。

仓库创建后，返回 PowerShell 初始化本地 Git 仓库并提交：

```powershell
cd "<本仓库所在目录>\soulheart"
git init -b main
git add .
git commit -m "docs: publish Soulheart 3.1.0"
```

若 Git 提示尚未配置身份，请先设置显示名与邮箱，再重新提交。邮箱可使用 GitHub 提供的 noreply 邮箱，或账号中已验证的邮箱：

```powershell
git config user.name "<你的 GitHub 显示名>"
git config user.email "<你的 GitHub 邮箱>"
git commit -m "docs: publish Soulheart 3.1.0"
```

然后绑定刚创建的空仓库并推送：

```powershell
git remote add origin https://github.com/Sleeping-EN/dsh-whale-soulheart.git
git push -u origin main
```

若提示远端已有内容，**请勿强制推送**；应先确认是否在已初始化的仓库上重复建库。推送完成后刷新 GitHub 页面，确认 README 已显示。

### 可选：补充仓库元数据

1. 在仓库主页右侧点击 **About** 旁的齿轮图标。
2. **Description** 填写一句话简介；**Website** 可暂时留空。
3. **Topics** 可添加：`deepseek-harness`、`dsh`、`soulheart`、`ai-companion`。
4. 点击 **Save changes**。

`package.json` 已填写 `repository`、`bugs` 与 `homepage`，均指向 `Sleeping-EN/dsh-whale-soulheart`。npm 包页面会依据 `repository` 解析 README 中的相对链接；如之后更换 GitHub 用户名或仓库名，应同步修改这三处。

## 2. 启用 Discussions

1. 打开仓库主页，点击上方 **Settings**。
2. 向下找到 **Features**，点击 **Set up discussions**。
3. 在 **Start a new discussion** 中根据需要修改欢迎帖。示例：

   > 这里是 Soulheart 的使用交流区，可以分享配置、询问用法、讨论模块想法。请勿发布涉及隐私的内容。

4. 点击 **Start discussion**。

启用后，仓库顶部会出现 **Discussions**。README 的「社区与支持」已包含完整的 Discussions 地址；若无法打开，请确认仓库地址是否正确。

建议将可复现的问题与文档错误通过 Issues 跟踪，将使用交流与开放讨论放在 Discussions。无需立即活跃，先保留入口即可。

## 3. 发布 npm 包（仅文档）

前提：已安装 Node.js 与 npm，并登录具有发布权限的 npm 账号。**这是公开发布，不应作为普通测试。** 请先确认将要发布的是 `dsh-whale-soulheart@3.1.0`。

```powershell
cd "<本仓库所在目录>\soulheart"

# 1. 查看打包内容
npm pack --dry-run

# 2. 登录；可能打开浏览器或要求验证码，如启用双重验证，请按提示输入
npm login
npm whoami

# 3. 发布非作用域公开包（默认即为 public）
npm publish
```

若 npm 要求一次性验证码，请在提示下输入验证器中的当前验证码。请勿将验证码、token 或其他凭据写入 Issue、README 或聊天记录。发布后可查询：

```powershell
npm view dsh-whale-soulheart version
npm view dsh-whale-soulheart dist.tarball
```

预期版本为 `3.1.0`。也可打开 <https://www.npmjs.com/package/dsh-whale-soulheart> 检查页面与 README。npm 包内容由 `package.json` 的 `files` 字段控制，包含 README、CHANGELOG、LICENSE、CONTRIBUTING、ROADMAP、`docs/`、`examples/` 与 `scripts/`；**不包含**可执行插件、`node_modules` 或个人状态文件。

> 若需先验证发布流程，可在本地使用 `npm pack`，或使用私有测试包；不要用正式公开名称试发。

## 4. 创建 Git 标签与 GitHub Release

建议在同一天完成版本标签与 Release。先推送标签：

```powershell
git tag -a v3.1.0 -m "Soulheart 3.1.0"
git push origin v3.1.0
```

随后在 GitHub 仓库右侧点击 **Releases** → **Draft a new release**：

1. **Choose a tag** 选择 `v3.1.0`；
2. **Release title** 填写 `Soulheart 3.1.0 · V3.1`；
3. 正文从 [CHANGELOG.md](../CHANGELOG.md) 的 `[3.1.0]` 一节复制；
4. 完成后点击 **Publish release**。

Git 标签按常见习惯写作 `v3.1.0`；npm 包版本仍写作 `3.1.0`。

## 5. 发布后的补充事项

- 在 README 的「社区与支持」中补充抖音、B 站等主页的真实链接。现有文稿仅保留提醒注释，未写入占位地址。建议在打 `v3.1.0` 标签与发布 npm 前补齐；若发布后才获得链接，应记入 CHANGELOG 的 `[Unreleased]`，随下一个补丁版本（例如 3.1.1）发布。不要移动已发布的 `v3.1.0` 标签，也不要用同一版本号重新发布 npm 包。
- 新建 Issue，确认可选模板为「问题反馈」与「功能建议」。
- 以后发布新版本时，按 [版本规则](versioning.md) 先更新 CHANGELOG 与 `package.json`，再打标签、创建 Release 并发布 npm；不得修改同一版本号下的已发布内容。

## 参考文档

- [创建 GitHub 仓库](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository)
- [将本地仓库推送到 GitHub](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)
- [启用 GitHub Discussions](https://docs.github.com/en/discussions/quickstart)
- [发布非作用域公开 npm 包](https://docs.npmjs.com/creating-and-publishing-unscoped-public-packages)
