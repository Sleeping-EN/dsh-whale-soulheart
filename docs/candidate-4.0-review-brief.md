# Candidate 4.0 — 独立审查请求（待 Lumen）

> **历史说明：这是第一轮审查请求（基线 `7652814` / 包 `839cf73`）。它已用于首轮独立审查并产生第二轮整改报告；最新整改材料见 [第二轮整改报告](candidate-4.0-review-remediation-2.md)、[RPC 威胁模型](candidate-4.0-rpc-threat-model.md) 与新的 `round2-review-kit`。**

> 状态：**尚未审查**。这是提交给独立审查者的请求，不是审查结论。
> 请求日期：2026-12-19
> 代码基线：`main` @ `7652814`；已发布基线为 3.4.0（`4c72fc6`）
> 环境：DSH `0.3.0-rc.4` / Windows Desktop；隔离 Web profile 也使用同一运行时。

## 背景

Candidate 4.0 阶段的目标是：共享 Protocol/Schema/模块定义、双模式边界、无 `rhythm.json` 的安装/初始化体验、旧数据兼容迁移、备份恢复、受控写入和 Phase 0 门槛。正式版本号待产品负责人决定，**未发布 4.0.0**。

- 设计：[Candidate 4.0 架构设计](candidate-4.0-architecture.md)
- 实现与测试声明：[Candidate 4.0 验证记录](candidate-4.0-verification.md)
- 共享协议：[protocol/README.md](../protocol/README.md)
- Phase 0：[Phase 0 决策记录](plugin-phase0-decisions.md)（仍未通过）

## 需要独立核实的事项

1. **Protocol 与 Schema**
   - `protocol/rhythm.schema.json` 与 `protocol/validate-rhythm.mjs` 是否一致；本地 HH:mm pattern、RFC 3339 `last_speak`、可选 `schema_version`、未知字段允许规则是否符合声明。
   - 是否应再用标准 JSON Schema 验证器（如 Ajv）交叉验证；当前自查只使用仓库内的小型验证器。
2. **数据源与设置**
   - 设置文件 `$DSH_HOME/soulheart/config.json` 的优先级与失败关闭行为；无效设置不自动回退是否清楚可恢复。
   - 3.4 兼容自动发现是否仍然合理；全新 profile 隔离测试是否足以支持“P1 开发者本地通过”。
3. **受控写入**
   - 初始化/导入只在目标不存在时创建；迁移预览/确认；revision 冲突；进程内锁；外部程序并发修改的合理边界。
   - 备份恢复：缺失目标时以 `revision: null` 恢复；原样写回备份文本；写入后 SHA-256 回读；迁移失败仅在仍是本次 revision 时回滚。
   - 是否存在可被绕过或会静默覆盖用户数据的路径。
4. **权限边界**
   - 无 Agent 工具、全局提示或定时器；心跳只用 `schedule.list`。Dashboard RPC 的确认 flag 不是独立认证；文档是否准确而非夸大。
5. **模块与用户扩展**
   - 模块注册 Schema 是否足以作为 A–H 的基础；字段/依赖/权限声明是否虚假承诺。
   - 用户扩展 CLI（模板/校验/不覆盖初始化）是否与官方规则分离；当前不执行自定义模块。
6. **文档真实性**
   - “开发者本地验证”“内部第二视角审查”“Lumen 独立审查”是否分开；有没有把候选结论写成正式发布。
   - 是否仍有与实现不符的承诺。

## 本地验证入口

以下命令在仓库根目录执行；不需要读取真实用户 `rhythm.json` 才能运行：

```powershell
npm run check
npm run protocol:crosscheck
node scripts/check-rhythm.mjs examples/rhythm.json
node scripts/check-extension.mjs examples/custom-extension.json
git show --stat --oneline 7652814
git diff 4c72fc6..7652814
```

写入、迁移、恢复、冲突和设置测试使用临时目录。真实用户文件、真实任务和桌面 profile 不应在审查中被改动。真实 UI 与隔离 fresh profile 的开发者本地记录在验证记录中；未提交完整日志/截图的限制已注明。

## 需要明确区分

- 自动化测试：`npm test` 共 79 项通过；Ajv 对照 55 例 0 差异；`npm run check` 见验证记录最终计数。
- 开发者本地验证：真实 DSH 临时夹具的 UI 操作、隔离 `DSH_HOME` 的全新 Web profile（无 `rhythm.json` → 未配置 → 新建模板 → 重启保留）。
- 内部第二视角代码审查：另一个上下文完成的只读审查，**不是 Lumen**。
- Lumen 独立审查：**尚未进行**。
- Phase 0：**未通过**；P0-A 心跳续期、P0-B Session 隔离、P0-C 停用/卸载任务语义仍需实测与产品决策。

## 请给出的结论

请按问题给出审查结论与复现证据，并明确区分：已确认正确、存在缺陷、无法验证、需要产品决定。对发现的问题请指出文件、行为与建议；不要只以“看起来完成”判断。
