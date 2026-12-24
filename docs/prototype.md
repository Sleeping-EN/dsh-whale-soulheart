# Soulheart 插件原型（3.4.0）

> 本文对应最新公开发布 **3.4.0**。`main` 中已开始 Candidate 4.0 的未发布数据源/迁移开发，见 [Candidate 4.0 架构设计](candidate-4.0-architecture.md)。
>
> **历史原型资料**：这里的只读 Overview/Modules 与“全部未接入”描述的是 3.4 原型。当前 4.3.0 候选的模块能力阶段、四类状态与边界以 [A–H 模块状态](a-h-module-status.md) 为准；不要用本文判断当前功能。

这是 Phase 1.5 的可安装 DSH 原生插件原型：**Host 读取真实 `rhythm.json`，Dashboard 只读展示，并通过公开 Schedule API 观测心跳任务**。这不是完整 A–H 插件，也不代表 Phase 0 已通过。

- 目标环境：DSH `0.3.0-rc.4`，Windows Desktop。
- 当前提供：Bundle 骨架、侧栏入口、原生主面板、只读 Overview 与 Modules、Host 侧状态访问服务、心跳任务查询。
- 当前不提供：状态编辑、模块开关、创建或续期心跳、记忆/日记读取、Agent 提示或工具注入。
- 读取失败时不会用默认值或演示数据冒充真实状态。完整验收与风险见 [Phase 1.5 报告](phase-1.5.md)。

![Soulheart Overview（个人状态值已不透明遮盖）](screenshots/phase-1.5-overview.png)

## 安装

1. 在 DSH 打开 **插件** → **添加插件** → 选择安装第三方插件，然后在本地路径中填入本仓库根目录（含 `package.json` 的那个目录）。
2. 安装完成后启用 **Soulheart**。如果已打开的页面没有立即更新，刷新一次页面。
3. 左侧侧栏的全局入口会出现 Soulheart 心形图标。点击后进入原生主面板。
4. 要停用：在 **插件** 中关闭 Soulheart 的开关。左侧入口和主面板会随插件停用一起移除；宿主已有的定时任务**不会**自动暂停。
5. 再次打开开关后入口恢复；不需要重新安装或重新做状态配置。

也可以从本机由 DSH 助手执行 `plugin_manager` 的 `install_bundle`，目标为本仓库的绝对目录。不要通过手动修改 profile 文件来安装。

> 这个原型不需要 `npm install` 来启用。仓库中已包含构建好的 `client.js`；修改客户端源码后请执行 `npm run build`。

### 数据源

- Host 只读解析 `rhythm.json`：先看 `SOULHEART_STATE_FILE` 环境变量，再看 DSH 默认工作区，最后看当前仓库所在工作区的上一级目录；采用第一个实际存在的候选。
- 当前验证的安装命中 `workspace/rhythm.json`。文件属于使用者；**不要把真实 `rhythm.json` 提交到 Git 或发给他人**。
- 没有数据源选择界面，本阶段也不会自动创建文件。文件缺失、格式错误、字段校验失败、版本不兼容或不可读都有独立提示。
- 状态服务无法阻止其他 DSH 文件工具访问该文件。

## 页面

- **Overview**：
  - 数据源连接与 `rhythm.json` 读取状态；
  - 今日状态、梦境、心情、纪念日概览与模块信息（来自状态文件，或明确标注未读取）；
  - 心跳任务状态、下一次计划时间、最近投递时间与归属匹配说明；
  - “刷新”会重新请求一次 Host 快照，不会写入状态文件。
- **Modules**：A–H 八个模块的名称、说明与实现状态。所有模块仍是“文档协议 · 未接入”；`rhythm.json` 不包含启用模块信息，页面不会推断已启用状态。

![Phase 1.5 模块页](screenshots/phase-1.5-modules.png)

侧栏入口（沿用 3.3.0 的入口样式）：

![Soulheart 侧栏入口](screenshots/prototype-sidebar.png)

## 当前边界

- **只读。** Host 读取并校验真实 `rhythm.json`，但本阶段没有写入入口；真实文件的内容、大小与修改时间在验证期间未变。
- **心跳只查询。** 仅调用 `schedule.list` 读取已有任务；不创建、不续期、不暂停、不修改或删除任务。只有同时匹配自身任务 id、`rhythm.json` 与 Soulheart 标记的任务才会被显示；这是协议特征关联，不是创建者所有权证明。
- **投递回执 ≠ AI 执行。** 最近投递时间只来自 Schedule 的 `lastDelivery`；“已投递”不代表模型已经实际行动或完成本轮。
- **没有记忆。** 不读取 `dsh-memory-engine` 私有存储，不建立第二套记忆系统。
- **没有完成 Phase 0。** 作用域隔离、停用语义等仍见 [Phase 0 决策记录](plugin-phase0-decisions.md) 与评估报告。
- **兼容性范围有限。** `engines.dsh` 声明 `^0.3.0-rc.4`；本次只在 DSH 0.3.0-rc.4 上实测。暗色主题与约 390px 移动布局未单独截图验收。
- **已通过 3.4.0 完整重启。** 使用者关闭并重新打开 DSH 后，侧栏入口仍在，点击可重新读取真实状态。

## 测试与交付

```powershell
npm run build
npm test
npm run check
npm pack --dry-run
```

- `client.js` 由 `src/client/index.js` 与 `src/core/modules.js` 生成；源码变更后未重建会由 `build:check` 发现。
- Node 测试覆盖：状态结构校验与错误分类、状态服务、心跳归属过滤、原子写入/备份/失败回滚/并发、插件清单与禁止项。实际项数与最终命令结果见 [Phase 1.5 报告](phase-1.5.md)。
- 公开截图中的个人状态值已用不透明色块遮盖；未遮盖的原始截图只存于本地私有证据，不进 Git 或 npm 包。

## 文件与职责

```text
package.json                     Bundle、Client、locale、icon 与兼容声明
cordis.patch.yml                 Host 行
src/core/modules.js              A–H 共享定义（全部标记为 documented）
src/core/state.js                rhythm.json 校验、版本识别与规范化
src/core/heartbeat.js            心跳任务三项协议特征匹配
src/host/index.js                Host 入口；建立只读状态服务与 RPC
src/host/state-service.js        数据源解析、状态读取与任务查询
src/host/state-file.js           未接通的原子写基础（仅测试）
src/host/rpc.js                  Client→Host 只读快照通道
src/client/index.js              Dashboard 源码，生成 client.js
scripts/build-client.mjs         生成与检查 client.js
client.js                        ModuleLoader 客户端产物
locale/{en,zh}.json              Plugin Manager 元数据
icon.svg                         原创图标
tests/                           状态、心跳、原子写、服务与原型测试
docs/phase-1.5.md                Phase 1.5 验收、边界与待决定事项
```

原型不导入私有 UI 包，不使用 iframe，不加载远程资源。Dashboard 通过公开的 `slots`、`locale` 与 `connection.rpc` 服务注册与读取；`main` 的主面板 key 与 `sidebar.panellist` 的 id 都是 `soulheart`。
