# Soulheart 4.2.0 GitHub Wiki 更新清单与待发布内容

> **发布后注记（2026-12-24）**：本清单为发布前准备记录。正式发布前已把 8 页 Wiki 的状态文案更新到 4.2.0 正式发布，并同步到本目录 `wiki-preview/`；最终 Wiki 推送在 main/Release/npm 完成后执行。更新后的 Wiki 预览提交：`29b8ba901c2b82aa6cdd0456caabfe4b70a4a05f`。

日期：2026-12-24 · 状态：**本地 Wiki 预览已准备，未推送 Wiki** · 原 Wiki 克隆/预览：`soulheart-wiki-41-preview`（`master`，`5ef7e20`）→ 新预览 `soulheart-wiki-42-preview` 分支 `release/4.2.0-preview`

## 1. 现有 Wiki 盘点（只读）

- 现有页面：`Home.md`、`_Sidebar.md`、`FAQ.md`、`Design‐notes.md`、`Credits.md`（5 页）。
- 导航：`_Sidebar` 以 Home / FAQ / Design-notes / Credits + 项目文档（README、开始使用、一天闭环、模块清单、路线图）+ 参与（Discussions/Issues）组织。
- 本地 `soulheart-wiki-41-preview` 的 `HEAD=5ef7e20265ae7c8a641b035d84f24d49e1df3874`，`git ls-remote origin` 的远端 HEAD 也是该提交（2026-12-24 读取）。该 Wiki 页面仍停在 4.0.5 世代（“心跳仍只读 / 4.1 开发中”等已过时）。
- 保留：旧克隆 `soulheart-wiki-41-preview` 完全未改；新预览从它复制并仅扩展/更新 4.2 所需内容。旧版本说明移到“历史版本说明（保留）”，没有删除历史页面。

## 2. 新预览提交与改动清单

- 本地预览分支：`release/4.2.0-preview`，**提交 `478e565e55a6fd158deafbdf1a9e2c8e83d61fd4`**（在旧 Wiki HEAD `5ef7e20` 之上）。
- 改动文件 7 个：4 个更新 + 3 个新增（198 行插入 / 30 行删除）；远程未推送、未改主仓库 main。

| 页面 | 改动 | 待发布内容摘要 |
| --- | --- | --- |
| `Home.md` | 更新 | 当前公开最新改回实际 **4.1.0**；说明 **4.2.0 发布候选未发布**；4.1.1 未单独发布随 4.2 交付；4.2 快速入口（Release Notes、安装升级、A 心跳、状态边界）；旧 4.0.5/4.0.3 保留为历史说明。 |
| `_Sidebar.md` | 更新 | 保留原有导航，新增“4.2.0 发布候选（未发布）”分组，链到三个新页。 |
| `FAQ.md` | 更新 | 去掉“当前 4.0.5/心跳只读/A–H 只有部分实现”等过期现状；更新为公开 4.1.0 + 4.2 候选；A 内部心跳不调模型/不发消息/不建 schedule；移除 `dsh-memory-engine` 必需与过期 `memory_save` 叙述；数据位置改为当前 `a-routine`/heartbeat 路径。 |
| `Design‐notes.md` | 更新 | 顶部加历史说明：主体保留 3.4 文档协议设计，4.2 正式 A 心跳改用 Host timer 而非提示词续期；无 `dsh-memory-engine` 依赖或记忆运行时；旧正文保留。 |
| `4.2.0-Install-and-Use.md` | 新增 | 4.2 候选安装、从 4.1.0 的 rc.4 升级、数据位置、配置/使用入口、回退到 4.1.0、已知边界。链接主仓库 Release Notes / 用户指南。 |
| `A-Routine-Heartbeat.md` | 新增 | A 作息配置 vs 心跳授权、Dashboard/Agent 权限机制、会话/周期/版本/撤权 tombstone、静默窗、0–5000ms 普通宽限、重启对账不补发、故障原因表（session/config/ledger/timer/orphan 等）与自然语言示例。 |
| `Scope-and-Status.md` | 新增 | 明确区分“已实现（4.2 候选）”“实验/研究原型（H-0/H-1、不随本版本）”“未来规划（4.3 未启动、G 主动沟通等）”；权限/数据边界。 |
| `Credits.md` | 未改 | 原有作者与致谢保留。 |

## 3. 待发布内容文件

预览源在 `soulheart-wiki-42-preview/`；同内容的交付副本在 `release/4.2.0/wiki-preview/`（8 个 Markdown 文件：上述 7 个 + 未改的 Credits）。待发布内容即该目录全部文件；正式推送时建议以新分支提交 `478e565…` 为本地基准，按负责人批准的方式更新 Wiki（不携带预览目录中的本地 `.git`）。

## 4. README ↔ Wiki 链接与内容一致性核查

- 自动链接审计（`logs/wiki-link-check.json`）：8 个 Wiki 页中的 58 个仓库/Wiki 内链均能对应到当前候选树的文件/Wiki 页；broken 0；9 个外部站点链接（Issue/Discussions/Release 链接）不纳入本地文件核查。
- 关键链接：`Home`/`_Sidebar` 新增三个 Wiki 页以及 `blob/main/docs/4.2/4.2.0-release-notes.md`、`4.2.0-user-guide.md`、`4.2.0-a-product-user-guide.md`、`ROADMAP.md`、`a-h-module-status.md`；这些文档在当前候选树中存在。**注意：GitHub Wiki 链接指向 `main`，必须先在获准后合并 main，再推送 Wiki**，否则链接将在远端 404。
- 内容一致性复核：版本状态（公开 4.1.0 / 4.2.0 候选未发布）、4.1.1 未单独发布并入 4.2、DSH 0.3.0-rc.4/rc.5/Windows/Node 条件、安装命令、数据路径、默认关闭/显式授权、内部事件无消息/无 Agent/无模型/无 DSH schedule、回退保留撤销、A–H 与 4.3 边界，与 README、Release Notes、用户指南和主报告口径一致。旧 Wiki 中已过时的 4.0.5 状态不再声称当前。
- **公开候选脱敏后隐私复扫**：`release/4.2.0/wiki-preview/` 的 8 个 Wiki 页面与 `soulheart-wiki-42-preview` 内容一致；不含本机用户目录、账号名、密钥/凭据/手机等命中（链接均为公开 GitHub 地址或占位文档路径）。版本只出现“公开 latest 4.1.0 / 4.2.0 候选未发布”，不将候选写成已发布，也不把 4.3/研究原型写成已实现。

## 5. 发布步骤（待授权，本次不执行）

1. 先完成主仓库合并/main 文档可用（见 [四渠道发布顺序](Soulheart-4.2.0-Release-Order-and-Incident-Plan.md)）。
2. 经负责人批准后，用 `soulheart-wiki-42-preview` 分支内容更新 Wiki 仓库（`https://github.com/Sleeping-EN/dsh-whale-soulheart.wiki.git`），建议新提交而非强推；保留 5ef7e20 之前的历史。
3. 发布后读回 Wiki 页面，确认 Home、Sidebar 与三个新页可访问、链接落地，并核对没有未批准的新改动。
4. 若出问题：Wiki 可逆，可回退到 `5ef7e20`；不得改动主仓库 Tag/npm 版本。

**当前授权边界**：没有推送任何 Wiki 提交或远端分支；本次交付只含本地预览与更新清单。
