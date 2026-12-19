# Candidate 4.0 — 4.0.0 发布前流程验证报告

> **后续状态**：本文为第二轮/第三轮预验证记录；第四轮最终验收（候选 4.0.0、92 项测试、真实 DSH 0.3.0-rc.4 隔离环境）见 [Candidate 4.0.0 最终验收报告](candidate-4.0.0-final-acceptance.md)。

> 运行时验证基线：`main` @ `7652814`（第二轮 `27f3e3e` 未改 `src/`）；测试基线：`27f3e3e`；DSH `0.3.0-rc.4` / Windows Desktop；日期：2026-12-19
> 这是开发者实测 + 自动化验证。Lumen 独立审查尚未完成；Phase 0 未通过。
> 所有结果分为 **自动化测试**、**开发者实测（隔离环境）**、**尚未验证**。

## 结论

双模式的基础流程与旧数据迁移已实际跑通：新用户无 `rhythm.json` 时能打开 Dashboard、看到未配置、通过 UI 新建模板；Host 重启与禁用/重启用后入口和设置仍正确；旧无版本文件经 UI 预览/确认迁移，未知字段保留、原件备份哈希吻合；Document Mode 在只有协议文件的临时目录中独立运行。

**这些证据仍不足以建议立即发布 4.0.0**：Phase 0 未通过、独立审查未完成、部分错误与生命周期只在自动化测试中覆盖。第三轮收尾已在 Windows 加入命名管道锁（只覆盖同机同解析路径的协作 Soulheart 写入者，外部直接编辑/别名/非 Windows 不覆盖）；详见 [第三轮收尾报告](candidate-4.0-round3-finalization.md)。发布决策见文末。

## 1. 本轮开发者实测（隔离环境）

使用全新临时 `DSH_HOME`，`fresh-clean` profile 只含 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app` 与干净复制出的 Soulheart（不含 `.git`/`node_modules`，父目录没有 `rhythm.json`）。启动目录是该干净副本。使用同一已安装 DSH `0.3.0-rc.4` 运行时、独立 Web Host、新 Edge 窗口。没有改 desktop profile 或真实用户 `rhythm.json`。

### 新用户

| 步骤 | 结果 | 证据类型 |
| --- | --- | --- |
| 无文件环境启动 Host；Soulheart 侧栏入口可见；Dashboard 显示“尚未配置数据源”，状态卡显示未配置/未读取 | 通过 | 开发者实测（截图为会话内 UI 观察） |
| 在数据源页填写临时绝对路径，点击“新建最小模板” | 通过：页面提示已创建并设为数据源，当前数据源转为“读取成功” | 开发者实测 |
| 重启隔离 Host，重新打开页面 | 通过：仍显示 `ui-new-state.json`，来源为“已保存的数据源”，内容读取成功 | 开发者实测 |
| 重复初始化不应覆盖已有数据 | 通过 | 自动化测试（`data-service.test.mjs`、`release-workflows.test.mjs`） |
| 从已有 JSON 导入并受未知字段保留 | 通过 | 自动化测试；本轮**未重复**做 UI 文件选择导入 |

### 旧用户迁移

临时旧文件没有 `schema_version`，含 `mood` 和未知顶层字段 `future_custom_field: "keep-through-migration"`。迁移前 SHA-256：`3a3f3a270bdb5f55c3807dc1b97eaa282b1cd08bdfc7f5e80e9e864d6764d82d`。

| 步骤 | 结果 | 证据类型 |
| --- | --- | --- |
| 通过数据源页选择旧文件 | 通过：读取成功 | 开发者实测 |
| 点击“预览迁移” | 通过：仅提示将添加 `schema_version:1` 并保留 1 个未知顶层字段；此时文件未改 | 开发者实测 |
| 点击“确认迁移” | 通过：界面显示迁移后生成备份；磁盘文件 `schema_version:1`，`future_custom_field` 与 `mood` 保留 | 开发者实测 + 磁盘读取 |
| 迁移前备份完整性 | 通过：备份是原始字节，SHA-256 与迁移前完全一致 | 开发者实测 + 磁盘哈希 |
| 迁移写入后回读 | 通过；状态 revision 等于内容 SHA-256 | 自动化测试 |
| 外部修改/冲突保护 | 通过：预览后外改或写入期间外改返回 revision-conflict，不覆盖外部内容 | 自动化测试 |
| 迁移失败不损坏原件 | 通过：注入 rename 失败保留原件并清理临时文件；迁移verify失败按 revision 条件回滚 | 自动化测试；未在 UI 注入故障 |
| 恢复备份 | 通过；缺失目标用 `revision:null`，原样写回 | 自动化测试；未在 UI 故障恢复步骤重复 |

### 生命周期与数据源异常

| 场景 | 结果 | 证据类型 |
| --- | --- | --- |
| 安装并启用 | 通过：隔离 profile 安装后入口可见 | 开发者实测 |
| 禁用 | 通过：插件页面的 Soulheart 开关关闭后，侧栏 Soulheart 入口消失 | 开发者实测 |
| 重新启用 | 通过：入口恢复；再次打开 Soulheart 仍显示已保存数据源且读取成功 | 开发者实测 |
| 插件重载/Host 重启 | Host 重启通过（新端口、同 profile 与数据目录）。没有单独测量 HMR 热重载 | 重启开发者实测；HMR 未单独验证 |
| 数据源缺失/损坏/不兼容 | 通过：分别显示 missing / invalid-json / invalid-shape / incompatible-version，不伪造默认值 | 自动化测试 |
| 权限不足（EACCES） | 通过：注入 readFile EACCES 后状态为 unreadable、data 为 null | 自动化测试；真实 OS ACL 未测试 |
| 设置文件损坏 | 通过：失败关闭并提供重置；不静默回退 | 自动化测试 |

## 2. 自动化验证

第二轮整改后 `npm test` 共 **86 项通过、0 失败**（原始 79 项的记录保留在上一轮；新增 Ajv 离线回退、跨进程、重放和关键字测试），其中与发布流程直接相关：

- `tests/release-workflows.test.mjs`：新用户无文件初始化与不覆盖；导入保留预设/未知字段；旧文件 preview/backup/migrate 与 unknown；Document Mode 在只有协议文件的临时目录中运行；注入 EACCES 不伪造状态。
- `tests/state-file.test.mjs`：原子写、备份、rename 失败、进程内串行、**外部写入发生在临时准备期间**、新文件在初始化期间出现。
- `tests/data-service.test.mjs`：确认校验、重复 initialize、备份名路径防护、外部修改后 revision 冲突、迁移迁移后回读、缺失目标恢复、BOM。
- `tests/schema-consistency.test.mjs`：自定义验证器与 Ajv 的 55 例对照及关键字覆盖。
- `tests/rpc.test.mjs`：异常 envelope、原型名方法、payload 路径忽略、错误不泄露、卸载后 reloading。
- `tests/state-service.test.mjs`、`settings-store.test.mjs`：数据源矩阵、环境覆盖、设置 BOM/锁/失败关闭。

## 3. 双模式兼容性

| 检查 | 结果 | 证据类型 |
| --- | --- | --- |
| Document Mode 不依赖 DSH 独立运行 | 通过：在只有 `protocol/` 与 `scripts/check-rhythm.mjs` 的临时目录中，无 `node_modules`，同一 Node 命令验证合法/非法文件 | 自动化测试 |
| Plugin Mode 正常读取共享协议/数据 | 通过：隔离 Host 读新建模板；旧文件迁移后读取成功 | 开发者实测 |
| 两模式数据结构一致 | 两模式共用 `protocol/rhythm.schema.json` 和 `validate-rhythm.mjs`；Ajv 对照一致；自动化测试覆盖接受/拒绝与未知字段 | 代码结构 + 自动化测试 |
| 用户自定义规则不被默认配置覆盖 | unknown 字段在迁移/导入/恢复中保留；extension 文件与官方 `protocol` 分离；CLI 只输出模板、不覆盖已有目标 | 自动化测试；**未做自定义规则在插件 UI 的执行验证**（未实现） |

## 4. 未验证 / 不可放行项

- **Phase 0 四项全部未通过**（见 [Phase 0 状态报告](candidate-4.0-phase0-status.md)）。
- Lumen 独立审查未完成；内部只读审查不等同于它。
- 未做真实多 Session/Agent 隔离、宿主任务暂停/清理、重复投递/崩溃恢复。
- 未做跨进程锁、断电、杀进程、真实 OS ACL；剩余 check-to-rename 窗口仍存在。
- 未做 UI 级导入、UI 级失败注入、HMR 热重载的单独验证。
- 未验证其他 DSH 版本或非 Windows 平台。

## 5. 发布建议

按任务书第十二节，本轮**不建议发布 4.0.0**：双模式基础/迁移/主要生命周期已通过开发者实测，但 Phase 0、独立审查、完整真实环境矩阵仍缺。当前继续称为 Candidate 4.0，`package.json` 版本和 npm `latest` 保持 **3.4.0**；不创建 v4 标签、不发布。

若产品负责人决定只做基础能力发布，应先逐项接受并披露上述未完成项；在此之前保持 Candidate 是更保守的选择。
