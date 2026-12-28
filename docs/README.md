# Soulheart 文档导航

**当前公开稳定版：4.12.0（2026-12-28，单 PA 引导整合，R1 四项 P1 已关闭）。4.13.0 是本地候选，尚未正式发布，待独立专项复审（B/D/E 手动基础体验，三项均为部分实现；RC2 真实 Host/UI QA 已在 Windows x64 的 DSH 0.4.0-rc.1 主流程与 0.3.0-rc.5 短链完成，V02/V03/V11 部分通过并披露限制；4.13.0 R1 定向修复已纳入，其它证据继承 RC2，最终 R1 包与受影响路径复验见外部 R1 回执）。上一正式版：4.11.1（DSH 0.3 / 0.4.0-rc.1 双版本兼容专项，仅增加兼容适配）。更早正式版：4.11.0（个体连续性、成长证据与模型迁移第一阶段，部分实现）、4.10.0（自主生活与跨模块协同第一阶段，部分实现）、4.9.1（文档一致性补丁）、4.9.0（J 知识第一阶段）、4.8.0（H 记忆第一阶段）、4.7.2、4.7.1、4.7.0、4.6.0、4.5.0 等。** **旧版本、阶段计划、独立审查与历史截图统一从[历史档案](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md)进入（仅仓库，需联网）。**

## 快速开始

- [项目 README](../README.md) · [English](../README.en.md) — 项目定位、最快安装路径与能力概览。
- [4.13.0 用户指南（本地候选，尚未正式发布）](4.13/4.13.0-user-guide.md) · [English](4.13/4.13.0-user-guide.en.md) — 睡眠与梦、小日子计划、纪念日的手动基础体验；旧数据只读、导出/导入与升级回退。
- [4.13.0 Release Notes](4.13/4.13.0-release-notes.md) · [English](4.13/4.13.0-release-notes.en.md) · [验证记录](4.13/4.13.0-verification.md) · [English](4.13/4.13.0-verification.en.md) — 候选变化、验证方法、RC2 基线结果、4.13.0 R1 定向修复（V02/V03/V11 仍部分通过并披露限制）与外部 R1 打包回执说明。
- [4.12.0 用户指南（公开稳定版）](4.12/4.12.0-user-guide.md) · [English](4.12/4.12.0-user-guide.en.md) — 四段引导、保护旧鱼、许愿/分步回退、反馈与完整退出。
- [4.12.0 Release Notes](4.12/4.12.0-release-notes.md) · [English](4.12/4.12.0-release-notes.en.md) · [验证记录](4.12/4.12.0-verification.md) — 公开稳定版的变化、证据与未测边界。
- [4.11.1 用户指南](4.11/4.11.1-user-guide.md) · [English](4.11/4.11.1-user-guide.en.md) — DSH 0.3→0.4 升级、备份与回退，以及继承的个体档案、成长、快照/导出、应用/回滚和应急恢复。
- [4.11.1 Release Notes](4.11/4.11.1-release-notes.md) · [English](4.11/4.11.1-release-notes.en.md) · [验证记录](4.11/4.11.1-verification.md) — 本版兼容变更、证据与边界。
- [DSH 兼容矩阵](../maintenance/dsh-compatibility-matrix.md) · [English](../maintenance/dsh-compatibility-matrix.en.md) — 0.3.0-rc.4 / rc.5、0.4.0-rc.1 的实测范围、版本声明和平台边界。
- [4.11.0 用户指南（更早正式版）](4.11/4.11.0-user-guide.md) · [English](4.11/4.11.0-user-guide.en.md) — 更早正式版的个体档案、成长、快照/导出、应用/回滚、应急恢复与边界。
- [4.11.0 Release Notes](4.11/4.11.0-release-notes.md) · [English](4.11/4.11.0-release-notes.en.md) · [验证记录](4.11/4.11.0-verification.md) — 更早正式版功能、证据与边界。
- [4.10.0 用户指南（更早正式版）](4.10/4.10.0-user-guide.md) · [English](4.10/4.10.0-user-guide.en.md) — 更早正式版的安装、自主生活/许愿/权限、J 学习与边界。
- [4.10.0 Release Notes](4.10/4.10.0-release-notes.md) · [English](4.10/4.10.0-release-notes.en.md) · [验证记录](4.10/4.10.0-verification.md) — 更早正式版功能、证据与边界。
- [4.9.1 用户指南（更早正式版）](4.9/4.9.1-user-guide.md) · [English](4.9/4.9.1-user-guide.en.md) — 更早正式版的安装、J 与文档修正。
- [4.9.1 Release Notes](4.9/4.9.1-release-notes.md) · [English](4.9/4.9.1-release-notes.en.md) · [验证记录](4.9/4.9.1-verification.md) — 更早正式版资料。
- [4.8.0 用户指南](4.8/4.8.0-user-guide.md) · [English](4.8/4.8.0-user-guide.en.md) — 更早正式版的 H 记忆用法。
- [Document Mode](document-mode.md) — 用完整提示词配置 DSH，无需安装 Soulheart 插件；可选使用，不承诺永久维护。
- [双模式：插件版核心与可选文档版](dual-modes.md) — 产品定位、能力差异及各自验收；文档版不承诺永久维护。

**新读者阅读顺序**：先看 [README](../README.md)，再看 [4.13.0 用户指南（本地候选）](4.13/4.13.0-user-guide.md) 了解 B/D/E 手动基础体验、旧数据保护与升级回退；公开稳定版仍是 4.12.0，其四段引导、保护旧鱼、许愿/回退与退出见 [4.12.0 用户指南](4.12/4.12.0-user-guide.md)。永久删除不会自动清除已有备份或已导出的副本；所有写入仍须预览和确认；离线导出副本不能保证远程擦除。旧版 3.x 指南不在本页列出，已在历史档案中保留。

## 使用指南

- [4.13.0 用户指南（本地候选，尚未正式发布）](4.13/4.13.0-user-guide.md) / [English](4.13/4.13.0-user-guide.en.md) — 手动睡眠与梦、小日子计划、纪念日、Guide 三条短句与表单、旧数据只读及 4.12.0 回退安全。
- [4.13.0 Release Notes](4.13/4.13.0-release-notes.md) / [English](4.13/4.13.0-release-notes.en.md) — 候选变化、兼容边界与候选发布状态。
- [4.13.0 验证记录](4.13/4.13.0-verification.md) / [English](4.13/4.13.0-verification.en.md) — 验证方法、自动化与 RC2 真实 Host/UI 结果、缺陷关闭、V02/V03/V11 部分通过限制与最终打包回执说明。
- [4.12.0 用户指南（公开稳定版）](4.12/4.12.0-user-guide.md) / [English](4.12/4.12.0-user-guide.en.md) — 一个入口四段体验：初次使用、增量接入、许愿与反悔、退出；V01–V11 证据见验证记录。
- [4.12.0 Release Notes](4.12/4.12.0-release-notes.md) / [English](4.12/4.12.0-release-notes.en.md) — 公开稳定版变化、兼容边界与发布状态。
- [4.12.0 验证记录](4.12/4.12.0-verification.md) / [English](4.12/4.12.0-verification.en.md) — 自动化、隔离 Host、UI、最终包证据与未验项。
- [4.11.1 用户指南（上一正式版，中文）](4.11/4.11.1-user-guide.md) / [English](4.11/4.11.1-user-guide.en.md) — DSH 双版本升级/回退，以及继承的个体档案、成长证据、快照、分项回滚与应急恢复。
- [4.11.1 Release Notes](4.11/4.11.1-release-notes.md) / [English](4.11/4.11.1-release-notes.en.md) — 本版兼容变更、升级/回退与未验项。
- [4.11.1 验证记录](4.11/4.11.1-verification.md) / [English](4.11/4.11.1-verification.en.md) — C01–C10 证据、已验证边界与未验项。
- [4.11.0 用户指南（更早正式版，中文）](4.11/4.11.0-user-guide.md) / [English](4.11/4.11.0-user-guide.en.md) — 更早正式版的个体档案、成长证据、快照、分项回滚与应急恢复。
- [4.11.0 Release Notes](4.11/4.11.0-release-notes.md) / [English](4.11/4.11.0-release-notes.en.md) — 更早正式版说明、升级/回退与未验项。
- [4.11.0 验证记录](4.11/4.11.0-verification.md) / [English](4.11/4.11.0-verification.en.md) — 更早正式版 V01–V12 证据、已验证边界与未验项。
- [4.10.0 用户指南（更早正式版，中文）](4.10/4.10.0-user-guide.md) / [English](4.10/4.10.0-user-guide.en.md) — 更早正式版的自主生活、许愿、权限、J 学习与回退。
- [4.9.1 用户指南（更早正式版）](4.9/4.9.1-user-guide.md) / [English](4.9/4.9.1-user-guide.en.md) — 更早正式版的安装、J 与文档修正。
- [4.10.0 Release Notes](4.10/4.10.0-release-notes.md) / [English](4.10/4.10.0-release-notes.en.md) — 更早正式版功能、证据与边界。
- [4.10.0 验证记录](4.10/4.10.0-verification.md) / [English](4.10/4.10.0-verification.en.md) — 更早正式版 V01–V12 证据、已验证边界与未验项。
- [4.9.1 Release Notes](4.9/4.9.1-release-notes.md) / [English](4.9/4.9.1-release-notes.en.md) · [4.9.1 验证记录](4.9/4.9.1-verification.md) — 更早正式版资料。
- [4.9.0 用户指南](4.9/4.9.0-user-guide.md) / [English](4.9/4.9.0-user-guide.en.md) — 更早正式版的 J 功能指南。
- [4.9.0 Release Notes](4.9/4.9.0-release-notes.md) / [English](4.9/4.9.0-release-notes.en.md) — 历史发布资料。
- [4.9.0 验证记录](4.9/4.9.0-verification.md) / [English](4.9/4.9.0-verification.en.md) — 历史验证资料。
- [4.8.0 用户指南（更早正式版）](4.8/4.8.0-user-guide.md) / [English](4.8/4.8.0-user-guide.en.md) — 更早正式版的 H 记忆、权限与数据回退。
- [4.8.0 Release Notes](4.8/4.8.0-release-notes.md) / [English](4.8/4.8.0-release-notes.en.md) — 历史发布资料。
- [4.8.0 验证记录](4.8/4.8.0-verification.md) / [English](4.8/4.8.0-verification.en.md) — 历史验证资料。
- [4.7.2 用户指南](4.7/4.7.2-user-guide.md) · [English](4.7/4.7.2-user-guide.en.md) · [4.7.2 Release Notes](4.7/4.7.2-release-notes.md) — 历史发布资料。
- [4.7.1 用户指南](4.7/4.7.1-user-guide.md) · [English](4.7/4.7.1-user-guide.en.md) · [4.7.1 Release Notes](4.7/4.7.1-release-notes.md) — 历史发布资料。
- [4.7.0 用户指南](4.7/4.7.0-user-guide.md) · [English](4.7/4.7.0-user-guide.en.md) · [4.7.0 Release Notes](4.7/4.7.0-release-notes.md) — 历史发布资料。
- [4.6.0 用户指南（更早正式版）](4.6/4.6.0-user-guide.md) · [English](4.6/4.6.0-user-guide.en.md) · [4.6.0 Release Notes](4.6/4.6.0-release-notes.md) 等历史发布资料仍保留原路径。
- [Credits / 作者与致谢](credits.md) / [English](credits.en.md) — 贡献与署名。
- [A–J 模块状态](a-h-module-status.md) — 实现阶段与启用、授权、运行状态的区别；H 与 J 为部分实现。

## 数据与安全

- [4.13.0 用户指南（本地候选）](4.13/4.13.0-user-guide.md) 说明 B/D/E 手动记录、旧 `rhythm.json` 字段只读、本机导出/导入、4.12.0 升级回退安全与备份；[4.12.0 用户指南（公开稳定版）](4.12/4.12.0-user-guide.md) 说明引导、保护旧鱼、许愿与分项回退、反馈和完整退出；[4.11.1 用户指南](4.11/4.11.1-user-guide.md) 说明 DSH 升级、备份、回退、工作区身份绑定，以及继承的个体档案、成长、开放导出、逐项回滚和应急恢复；[4.11.0 用户指南](4.11/4.11.0-user-guide.md) 与更早指南保留为历史资料。
- [Document Mode](document-mode.md) — 按愿望生成运行规则并记录本轮任务归属。另见[本地状态工具](local-tools.md)。
- [A–J 模块状态](a-h-module-status.md) — 读取失败时保留未知，不推断为未启用。
- 本包不包含凭据、真实用户状态或 QA 私有材料；请勿把私人 `h-memory` 数据库、`rhythm.json`、任务 id、会话或密钥提交到公开位置。

## 开发者中心

- [开放协议](../protocol/README.md) — 共享 Schema、模块定义和扩展规范。
- [A–J 模块状态](a-h-module-status.md) · [Versioning](versioning.md) · [Publishing](publishing.md)
- [贡献指南](../CONTRIBUTING.md) — 提交、隐私与检查要求。
- [README 维护规范](maintenance/readme-style.md) — 双语首页、版本入口与图片规则。
- [4.11.1 验证记录](4.11/4.11.1-verification.md) / [English](4.11/4.11.1-verification.en.md) — 本版 C01–C10 兼容验收与边界；[4.11.0 验证记录](4.11/4.11.0-verification.md) 保留更早正式版证据。
- [DSH 兼容矩阵](../maintenance/dsh-compatibility-matrix.md) / [English](../maintenance/dsh-compatibility-matrix.en.md) — 各 DSH 版本的声明、真实 Host 证据与未测项。
- [Wiki 当前快照（4.13.0 本地候选）](4.13/wiki-scope-and-status.md) — 仓库内当前 Wiki 源快照（未修改远端 Wiki）；[4.12.0 公开稳定版快照](4.12/wiki-scope-and-status.md)、[4.11.1 快照](4.11/wiki-scope-and-status.md)、[4.10 快照](4.10/wiki-scope-and-status.md)、[4.9 历史快照](4.9/wiki-scope-and-status.md)、[4.8 历史快照](4.8/wiki-scope-and-status.md) 与更早快照保留。

## 历史档案

- [历史档案索引](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md)（仅仓库，需联网）— 4.4.1 及更早的指南、Release Notes、验证记录、阶段计划、独立审查与历史截图；4.4.1 仍从 [4.4 目录](4.4/4.4.1-user-guide.md)直接访问。
- [4.3.1 及更早的完整 CHANGELOG](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/CHANGELOG-archive-4.3.1-and-earlier.md)（仅仓库，需联网）— 完整历史全文；主 [CHANGELOG](../CHANGELOG.md) 保留 4.13.0（本地候选）、4.12.0、4.11.1、4.11.0、4.10.0、4.9.1、4.9.0、4.8.0、4.7.2 及近期记录。
- 历史证据保留在仓库的 `docs/evidence/`；不随安装包分发。
- 需要离线操作时，只依赖本页“快速开始 / 使用指南 / 数据与安全”列出的文档；历史档案需要网络访问。
