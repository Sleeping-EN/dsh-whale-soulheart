# Soulheart 插件原型（3.3.0）

这是第一版可安装、可打开的 DSH 原生插件原型，**不是完整插件，也不代表 Phase 0 已通过**。

- 目标环境：DSH `0.3.0-rc.4`，Windows Desktop。
- 当前提供：Bundle 骨架、侧栏入口、原生主面板、只读 Overview 与 Modules。
- 当前不提供：状态文件读写、模块开关、心跳调度、记忆/日记读取、Agent 提示注入。
- 界面中的所有状态都是明确的空状态；没有示例数据被写成真实数据。

![Soulheart Overview](screenshots/prototype-overview.png)

## 安装

1. 在 DSH 打开 **插件** → **添加插件** → 选择安装第三方插件，然后在本地路径中填入本仓库根目录（含 `package.json` 的那个目录）。
2. 安装完成后启用 **Soulheart**。如果已打开的页面没有立即更新，刷新一次页面。
3. 左侧侧栏的全局入口会出现 Soulheart 心形图标。点击后进入原生主面板。
4. 要停用：在 **插件** 中关闭 Soulheart 的开关。左侧入口和主面板会随插件停用一起移除；再次打开开关后恢复。

也可以从本机由 DSH 助手执行 `plugin_manager` 的 `install_bundle`，目标为本仓库的绝对目录。不要通过手动修改 profile 文件来安装。

> 这个原型不需要 `npm install` 来启用。仓库中已包含构建好的 `client.js`；修改客户端源码后请执行 `npm run build`。

## 页面

- **Overview**：今日状态、心跳状态、梦境状态、心情状态、纪念日概览、模块启用情况。未连接的项目显示“未连接”或“暂无记录”，并说明原因。
- **Modules**：A–H 八个模块的名称、说明与当前实现状态。所有模块目前都标记为“文档协议 · 未接入”；启用状态显示为“未连接”。

![A–H 模块](screenshots/prototype-modules.png)

侧栏入口：

![Soulheart 侧栏入口](screenshots/prototype-sidebar.png)

## 验收结果（2026-12-19）

| 验收项 | 结果 | 依据 |
| --- | --- | --- |
| Plugin Manager 可以发现 | **通过** | `plugin_manager install_bundle` 识别出 `dsh-whale-soulheart@3.3.0` |
| 插件可以成功安装 | **通过** | 安装返回 `application: applied`、`enabled: true`，无警告 |
| 插件可以启用 | **通过** | 启用后实时插槽树出现 `soulheart` 的 `main` 与 `sidebar.panellist` 注册 |
| 侧栏出现 Soulheart 图标 | **通过** | 界面截图与实时插槽树均可见 |
| 点击图标打开 Dashboard | **通过** | 实际点击侧栏入口后打开原生主面板（见上图） |
| Dashboard 显示空状态 | **通过** | 六张卡片显示“未连接 / 暂无记录”；没有演示数据 |
| 禁用后清理资源 | **通过** | 禁用后侧栏条目消失，主面板切回会话页，`sidebar.panellist` 不再有 `soulheart` 条目 |
| DSH 重启后仍可加载 | **通过** | 重启 DSH 后侧栏 Soulheart 入口仍在；点击后 Overview 正常打开，空状态与版本号正确 |
| 构建和测试通过 | **通过** | 见下方命令与真实结果 |

### 测试与构建

```powershell
npm run build
npm run build:check
npm test
npm run check
npm pack --dry-run
```

- `npm run build`：生成 `client.js`（版本 3.3.0）。
- `npm test`：9 项通过，0 失败。
- `npm run check`：通过——18 个 Markdown、147 个链接、7 个 JSON；`client.js` 与源一致；9 项 Node 测试全部通过。
- `npm pack --dry-run`：通过——39 个文件，包含原型运行文件、说明与截图；不包含真实状态或私人数据。

> 重启后的验证由使用者在 2026-12-19 实际关闭并重新打开 DSH 后完成。

## 当前边界

- **没有状态源。** 未读取、校验或写入任何 `rhythm.json`，也没有修改真实用户状态。
- **没有心跳调度。** 不调用 `schedule_*`，不创建宿主级定时任务，也没有在全局注入 Agent 提示或工具。
- **没有记忆。** 不读取 `dsh-memory-engine` 的私有存储，不建立第二套记忆系统；Modules 页面对 F/H 只显示它们需要可选的外部记忆插件。
- **没有完成 Phase 0。** 心跳续期、作用域隔离与停用语义仍是[Phase 0 决策记录](plugin-phase0-decisions.md)中的待验证项。
- **兼容性范围有限。** `engines.dsh` 声明 `^0.3.0-rc.4`，本次只在 DSH 0.3.0-rc.4 上实测；其他版本尚未验证。
- **界面验证范围。** 使用宿主主题 token 的声明式样式；亮色主题已目测，暗色主题未单独截图验收。窗口宽度约 390px 的布局未做截图验收。
- **Client 产物由源码生成。** `client.js` 由 `src/client/index.js` 与 `src/core/modules.js` 生成；若修改源码而未运行 `npm run build`，原型测试会失败。

## 文件与职责

```text
package.json                 Bundle、Client、locale、icon 与兼容声明
cordis.patch.yml             Host 行
src/core/modules.js          A–H 共享定义（全部标记为 documented）
src/host/index.js            Host 入口；仅一个生命周期 effect
src/client/index.js          Dashboard 源码，生成 client.js
scripts/build-client.mjs     生成与检查 client.js
client.js                    实际交付给 ModuleLoader 的客户端产物
locale/{en,zh}.json           Plugin Manager 元数据
icon.svg                     原创图标
tests/prototype.test.mjs     清单、Bundle、生成物、禁止项等测试
```

原型不导入私有 UI 包，不使用 iframe，不加载远程资源。Dashboard 通过公开的 `slots` 与 `locale` 服务注册；`main` 的主面板 key 与 `sidebar.panellist` 的 id 都是 `soulheart`。
