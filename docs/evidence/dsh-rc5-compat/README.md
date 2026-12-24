# DSH 0.3.0-rc.5 compatibility smoke（2026-12-24）

范围：Windows，临时 `DSH_HOME` / 临时 `sdk-minimal` profile，不改真实 profile、不读用户数据、不调用模型。只验证**安装兼容性与 bundle 实际启动**，不是完整 Web/Dashboard 功能验收。

## 事实

- 运行时 `cordis_inspect` 的 Host `Runtime.getVersion` 返回 **`0.3.0-rc.5`**；`dsh --version` 同为 `0.3.0-rc.5`。DSH runtime Node v24.22.3 / Electron 44.11.5（A4 rc.5 live 运行记录）。
- 原 `package.json` 的 `engines.dsh` 精确锁定 `0.3.0-rc.4`。在 rc.5 临时 profile 执行 `dsh plugin --profile rc5compat add <repo>`：**被 `incompatible-version` 拒绝**，requirements `{"engines.dsh":"0.3.0-rc.4"}`；没有安装（`01-before-install-rejected.txt`）。
- 改为 `engines.dsh: "^0.3.0-rc.4"` 后同样命令 **exit 0**（`02-after-install-accepted.txt`）。用 `--from-default-profile sdk-minimal` 的临时 `rc5sdk` profile 也安装成功；`rc5-sdk-profile-package.json` 的 `dsh.profile.bundles` 包含 `@deepseek-ai/dsh-sdk-minimal` 与 `dsh-whale-soulheart`，并记录 `link` 到本 repo。
- `dsh --profile rc5sdk --dump-config` 包含 `# == dsh-whale-soulheart`、`- id: soulheart`、`name: dsh-whale-soulheart` 的合成配置行（`rc5-sdk-dump-config.yml`）。
- **rc5 sdk-minimal brief boot**：启动临时 `rc5sdk`，2.5 秒后关闭 stdin；进程 exit 0，stderr 为空（没有 `entry did not activate` 告警），elapsed 2648ms（`rc5-sdk-brief-boot.json`）。没有发送任务/模型请求/消息。
- 未找到 rc.4→rc.5 的专属 upgrade guide：安装包 `docs/upgrade-guide/README.md` 的 `v` sections 到 `v0.3.0-rc.2`，没有 `v0.3.0-rc.4` 段；不为这一点声称 API 无变化，兼容性以上述实际安装/启动及 A4 rc.5 live 为准。

## 范围声明

- 新的 `engines.dsh = "^0.3.0-rc.4"` 按 semver 接受 0.3.0-rc.4、0.3.0-rc.5、0.3.0、0.3.x（`<0.4.0`），拒绝 0.4.0。**已实际 smoke 的是 rc.4（旧 A4 live）和 rc.5（本次安装/启动 + A4 live）**；其他 0.3.x 版本未逐一验证，不能把范围自动接纳当作逐版本验收。
- 未做 rc.5 的完整 Web UI/Dashboard/RPC/真实用户场景验收；rc.5 的 A4 真实 timer 生命周期见 `docs/evidence/a4-live/run-20261223191347/`。
- 之前的精确 rc.4 安装记录与历史文档保留为历史记录，不回写成当时已经支持 rc.5。
