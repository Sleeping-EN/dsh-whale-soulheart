# Soulheart 文档导航

**当前公开稳定版：4.13.0（2026-12-28）。** 上一公开稳定版：4.12.0。**4.14.0 为本地候选，尚未正式发布。** 完整变更见 [CHANGELOG](../CHANGELOG.md)；4.12.0 及更早的版本资料按下方的“历史版本”与“历史档案”保留。快速开始区的安装与使用入口只指向当前公开稳定版，4.14.0 候选资料单列如下。

## 快速开始

- [项目 README](../README.md) · [English](../README.en.md) — 项目定位、安装命令、能力摘要与边界。
- [4.13.0 用户指南（当前稳定版）](4.13/4.13.0-user-guide.md) · [English](4.13/4.13.0-user-guide.en.md) — 安装、B/D/E 手动记录、使用引导、升级与回退。
- [4.13.0 Release Notes](4.13/4.13.0-release-notes.md) · [English](4.13/4.13.0-release-notes.en.md) · [验证记录](4.13/4.13.0-verification.md) · [English](4.13/4.13.0-verification.en.md) — 本版变化、证据与已披露限制。
- [DSH 兼容矩阵](../maintenance/dsh-compatibility-matrix.md) · [English](../maintenance/dsh-compatibility-matrix.en.md) — 已声明版本、实测范围与平台边界。
- [A–J 模块状态](a-h-module-status.md) — 实现阶段、真实授权、入口、默认值与限制。
- [Document Mode](document-mode.md) — 把完整提示词交给 DSH 的可选用法；插件是核心维护路径，文档版不承诺永久维护。
- [双模式：插件版核心与可选文档版](dual-modes.md) — 产品定位、能力差异与各自验收。
- [本地状态工具](local-tools.md) — 本地文件 UI 与旧命令行工具；不启动 DSH 心跳。
- [Credits / 作者与致谢](credits.md) · [English](credits.en.md) — 完整署名与致谢全文。

## 4.14.0 候选（尚未正式发布）

- [4.14.0 Release Notes（候选）](4.14/4.14.0-release-notes.md) · [English](4.14/4.14.0-release-notes.en.md) — 候选范围、通道语义、验证状态与已知边界。
- [4.14.0 候选用户指南](4.14/4.14.0-user-guide.md) · [English](4.14/4.14.0-user-guide.en.md) — 工作区/会话确认、G 主动联系、H 记忆主体与视角、F 来源标注；候选安装命令仅指向本地测试。
- [4.14.0 候选验证记录](4.14/4.14.0-verification.md) · [English](4.14/4.14.0-verification.en.md) — 功能 QA：V01/V03/V04/V10/V11 通过、V05–V07 限定通过、V08/V09 确定性范围通过；V11 正式化后离线渲染 93/93 grouped（272/272 raw、55 张截图、221 个相对目标，非 GitHub 线上）；V12 重打包，以及真实模型、GitHub 线上与外部 HTTPS 缺口。
- [4.14.0 Wiki 源快照（候选）](4.14/wiki-scope-and-status.md) — 仓库内候选快照，未修改远端 Wiki。

候选文档不构成稳定版承诺；公开稳定版的安装、Release、npm 与当前稳定版指南仍指向 4.13.0。

## 数据与安全

- 所有写入都须先预览、确认；永久删除不会自动清除已有备份或已导出的副本，离线导出副本不能保证远程擦除。详见当前稳定版用户指南与模块状态页。
- 读取失败时保留“未知”，不推断为未启用，也不会因此启用或授权。A–J 的实现、启用、授权、运行是四个独立事实；Dashboard 只是只读摘要。
- 本包不包含凭据、真实用户状态或 QA 私有材料；请勿把私人 `h-memory` 数据库、`rhythm.json`、任务 id、会话或密钥提交到公开位置。

## 开发者中心

- [开放协议](../protocol/README.md) — 共享 Schema、模块定义和扩展规范。
- [A–J 模块状态](a-h-module-status.md) · [Versioning](versioning.md) · [Publishing](publishing.md)
- [贡献指南](../CONTRIBUTING.md) — 提交、隐私与检查要求。
- [README 维护规范](maintenance/readme-style.md) — 双语首页、版本入口、稳定版绑定与图片规则。
- [DSH 兼容矩阵](../maintenance/dsh-compatibility-matrix.md) · [English](../maintenance/dsh-compatibility-matrix.en.md)
- [Wiki 当前快照（4.13.0 稳定版）](4.13/wiki-scope-and-status.md) — 仓库内源快照，未修改远端 Wiki；历史版本快照保留在各自版本目录。
- 历史证据保留在仓库的 `docs/evidence/`，不随安装包分发。

## 历史版本

<details>
<summary>展开 4.12.0 及更早的指南、Release Notes 与验证记录（按版本从新到旧）</summary>

| 版本 | 用户指南 | Release Notes | 验证记录 |
| --- | --- | --- | --- |
| 4.12.0 | [中](4.12/4.12.0-user-guide.md) · [EN](4.12/4.12.0-user-guide.en.md) | [中](4.12/4.12.0-release-notes.md) · [EN](4.12/4.12.0-release-notes.en.md) | [中](4.12/4.12.0-verification.md) · [EN](4.12/4.12.0-verification.en.md) |
| 4.11.1 | [中](4.11/4.11.1-user-guide.md) · [EN](4.11/4.11.1-user-guide.en.md) | [中](4.11/4.11.1-release-notes.md) · [EN](4.11/4.11.1-release-notes.en.md) | [中](4.11/4.11.1-verification.md) · [EN](4.11/4.11.1-verification.en.md) |
| 4.11.0 | [中](4.11/4.11.0-user-guide.md) · [EN](4.11/4.11.0-user-guide.en.md) | [中](4.11/4.11.0-release-notes.md) · [EN](4.11/4.11.0-release-notes.en.md) | [中](4.11/4.11.0-verification.md) · [EN](4.11/4.11.0-verification.en.md) |
| 4.10.0 | [中](4.10/4.10.0-user-guide.md) · [EN](4.10/4.10.0-user-guide.en.md) | [中](4.10/4.10.0-release-notes.md) · [EN](4.10/4.10.0-release-notes.en.md) | [中](4.10/4.10.0-verification.md) · [EN](4.10/4.10.0-verification.en.md) |
| 4.9.1 | [中](4.9/4.9.1-user-guide.md) · [EN](4.9/4.9.1-user-guide.en.md) | [中](4.9/4.9.1-release-notes.md) · [EN](4.9/4.9.1-release-notes.en.md) | [中](4.9/4.9.1-verification.md) · [EN](4.9/4.9.1-verification.en.md) |
| 4.9.0 | [中](4.9/4.9.0-user-guide.md) · [EN](4.9/4.9.0-user-guide.en.md) | [中](4.9/4.9.0-release-notes.md) · [EN](4.9/4.9.0-release-notes.en.md) | [中](4.9/4.9.0-verification.md) · [EN](4.9/4.9.0-verification.en.md) |
| 4.8.0 | [中](4.8/4.8.0-user-guide.md) · [EN](4.8/4.8.0-user-guide.en.md) | [中](4.8/4.8.0-release-notes.md) · [EN](4.8/4.8.0-release-notes.en.md) | [中](4.8/4.8.0-verification.md) · [EN](4.8/4.8.0-verification.en.md) |
| 4.7.2 | [中](4.7/4.7.2-user-guide.md) · [EN](4.7/4.7.2-user-guide.en.md) | [中](4.7/4.7.2-release-notes.md) · [EN](4.7/4.7.2-release-notes.en.md) | [中](4.7/4.7.2-verification.md) · [EN](4.7/4.7.2-verification.en.md) |
| 4.7.1 | [中](4.7/4.7.1-user-guide.md) · [EN](4.7/4.7.1-user-guide.en.md) | [中](4.7/4.7.1-release-notes.md) · [EN](4.7/4.7.1-release-notes.en.md) | [中](4.7/4.7.1-verification.md) · [EN](4.7/4.7.1-verification.en.md) |
| 4.7.0 | [中](4.7/4.7.0-user-guide.md) · [EN](4.7/4.7.0-user-guide.en.md) | [中](4.7/4.7.0-release-notes.md) · [EN](4.7/4.7.0-release-notes.en.md) | [中](4.7/4.7.0-verification.md) · [EN](4.7/4.7.0-verification.en.md) |
| 4.6.0 | [中](4.6/4.6.0-user-guide.md) · [EN](4.6/4.6.0-user-guide.en.md) | [中](4.6/4.6.0-release-notes.md) · [EN](4.6/4.6.0-release-notes.en.md) | [中](4.6/4.6.0-verification.md) · [EN](4.6/4.6.0-verification.en.md) |
| 4.5.0 | [中](4.5/4.5.0-user-guide.md) · [EN](4.5/4.5.0-user-guide.en.md) | [中](4.5/4.5.0-release-notes.md) · [EN](4.5/4.5.0-release-notes.en.md) | [中](4.5/4.5.0-verification.md) · [EN](4.5/4.5.0-verification.en.md) |

</details>

## 历史档案

- [历史档案索引](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md)（仅仓库，需联网）— 4.4.1 及更早的指南、Release Notes、验证记录、阶段计划、独立审查与历史截图；4.4.1 仍可从 [4.4 目录](4.4/4.4.1-user-guide.md) 直接访问。
- [4.3.1 及更早的完整 CHANGELOG](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/CHANGELOG-archive-4.3.1-and-earlier.md)（仅仓库，需联网）— 完整历史全文；主 [CHANGELOG](../CHANGELOG.md) 保留 4.13.0 起的完整记录。
- 历史证据保留在仓库的 `docs/evidence/`，不随安装包分发；离线操作时只依赖本页“快速开始 / 数据与安全”列出的文档。
