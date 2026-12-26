# Soulheart 文档导航

**当前开发候选：4.7.0 G 主动沟通第一阶段（2026-12-26，尚未正式发布）；当前正式版：4.6.0（2026-12-26 已正式发布）；上一正式版：4.5.0（2026-12-26 已正式发布）。** 本页只保留五个入口；旧版本、阶段计划、独立审查与历史截图统一从[历史档案](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md)进入（仅仓库，需联网）。

## 快速开始

- [项目 README](../README.md) · [English](../README.en.md) — 项目定位、最快安装路径与能力概览。
- [4.7.0 用户指南](4.7/4.7.0-user-guide.md) · [English](4.7/4.7.0-user-guide.en.md) — 4.7 G 本地提醒、授权预览、停止与回退。
- [4.7.0 Release Notes](4.7/4.7.0-release-notes.md) · [English](4.7/4.7.0-release-notes.en.md) — G 第一阶段范围、边界与已知缺口。
- [Document Mode](document-mode.md) — 不安装 DSH，独立管理本地状态文件。

**新读者阅读顺序**：先看 [README](../README.md)，再按用户指南了解 G 本地提醒、升级、F 日记、自主授权与停止、数据位置和回退。永久删除不会自动清除已有备份或已导出的副本；所有写入仍须预览和确认。旧版 3.x 指南不在本页列出，已在历史档案中保留。

## 使用指南

- [4.7.0 用户指南（中文）](4.7/4.7.0-user-guide.md) / [English](4.7/4.7.0-user-guide.en.md) — 当前候选的安装、G 本地提醒、F 日记、自主授权与停止、回退流程。
- [4.7.0 Release Notes（中文）](4.7/4.7.0-release-notes.md) / [English](4.7/4.7.0-release-notes.en.md) — 本版 G 范围、兼容性与回退说明。
- [4.6.0 用户指南（上一正式版）](4.6/4.6.0-user-guide.md) · [English](4.6/4.6.0-user-guide.en.md) · [4.6.0 Release Notes](4.6/4.6.0-release-notes.md)。
- [4.5.0 用户指南（更早正式版）](4.5/4.5.0-user-guide.md) · [English](4.5/4.5.0-user-guide.en.md) · [4.5.0 Release Notes](4.5/4.5.0-release-notes.md)。
- [Credits / 作者与致谢](credits.md) / [English](credits.en.md) — 贡献与署名。
- [A–I 模块状态](a-h-module-status.md) — 实现阶段与启用、授权、运行状态的区别。

## 数据与安全

- [4.7.0 用户指南](4.7/4.7.0-user-guide.md) 的“升级与安全”“G 本地提醒”“停止、失效与数据”说明 G 的本地数据、关联 F 授权、限额与停止/回退后果；4.6 的“F 日记”“自主行为”仍见 [4.6.0 用户指南](4.6/4.6.0-user-guide.md)。
- [Document Mode](document-mode.md) — 无 DSH 的独立文件管理和备份边界。
- [A–I 模块状态](a-h-module-status.md) — 读取失败时保留未知，不推断为未启用。
- 本包不包含凭据、真实用户状态或 QA 私有材料；请勿把私人 `rhythm.json`、任务 id、会话或密钥提交到公开位置。

## 开发者中心

- [开放协议](../protocol/README.md) — 共享 Schema、模块定义和扩展规范。
- [A–I 模块状态](a-h-module-status.md) · [Versioning](versioning.md) · [Publishing](publishing.md)
- [贡献指南](../CONTRIBUTING.md) — 提交、隐私与检查要求。
- [README 维护规范](maintenance/readme-style.md) — 双语首页、版本入口与图片规则。
- [4.7.0 验证记录](4.7/4.7.0-verification.md) / [English](4.7/4.7.0-verification.en.md) — G 自动测试、隔离 UI/Host 验证、升级回退与未验证项；[4.6.0 验证记录](4.6/4.6.0-verification.md) 保留。
- [Wiki 当前快照（4.7）](4.7/wiki-scope-and-status.md) — 仓库内当前 Wiki 源快照；[4.6 历史快照](4.6/wiki-scope-and-status.md) · [4.5 历史快照](4.5/wiki-scope-and-status.md) 与 [4.4 历史快照](4.4/wiki-scope-and-status.md) 保留。

## 历史档案

- [历史档案索引](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md)（仅仓库，需联网）— 4.4.1 及更早的指南、Release Notes、验证记录、阶段计划、独立审查与历史截图；4.4.1 仍从 [4.4 目录](4.4/4.4.1-user-guide.md)直接访问。
- [4.3.1 及更早的完整 CHANGELOG](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/CHANGELOG-archive-4.3.1-and-earlier.md)（仅仓库，需联网）— 完整历史全文；主 [CHANGELOG](../CHANGELOG.md) 保留 4.7.0、4.6.0、4.5.0、4.4.1 与 4.4.0 等近期记录。
- 历史证据保留在仓库的 `docs/evidence/`；不随安装包分发。
- 需要离线操作时，只依赖本页“快速开始 / 使用指南 / 数据与安全”列出的文档；历史档案需要网络访问。
