# Evidence Archive Plan — maintenance noise without losing audit evidence

日期：2026-12-20。范围：`docs/evidence`、发布审查证据。优先级：P2。该计划未执行任何删除/移动。

## 现状（实测）

- `git ls-files docs/evidence` = **138** 文件；总计 **13,181,679 bytes（13.18 MB）**。
- `screenshots` 36 文件，10.09 MB；其余为分轮日志/说明：
  - `round-2-remediation` 11
  - `round-3-finalization` 19
  - `round-4-final-acceptance` 42（含嵌套 screenshots）
  - `round-5-release-readiness` 43
  - `round-6-final-blockers` 23
  - `electron` 6
- 没有 `docs/evidence/README.md` 总索引，也没有逐版本来源/Hash 清单；这是维护噪声和可追溯性双重缺口。历史发布证据不可删除，不能为了仓库瘦身抹掉审计链。

## 目标

1. 主分支保持小：每个正式版本留一页**审查摘要** + 一份**证据索引**。
2. 大块截图、原始测试日志、中间状态移入对应 GitHub Release 的固定附件（zip 或 tar），可凭 SHA-256 与 version/commit 验证。
3. 每份证据能反查到：版本号、tag/commit、环境、测试命令、结果、产生时间、文件 SHA-256。索引不覆盖：下一个版本的索引是追加，不改旧条目。
4. Release 附件必须能在该 Release 的 assets 里取回；不能是半年后找不到的临时链接。

## 推荐结构

```
docs/releases/<version>/
  review.md                 # 1–3 页：范围、结论、版本、测试摘要、限制、审批
  evidence-index.md         # 索引：文件名/字节/SHA-256/来源/内容摘要
  evidence.tar.zst 或 zip    # 可选：只在 Release 附件保存时写链接与 digest
```

- 仓库只保留以上索引及必要的小型纯文本；大图/大日志从 Git 历史下一次版本开始不再新增（已有历史不重写）。
- GitHub Release 附件命名：`soulheart-v<version>-audit-evidence.zip`；上传后把 asset URL、asset digest（如 API 有）、sha256sum 写入对应 `evidence-index.md`。索引文件本身 commit 到 repo 并指向该 tag。
- 每个版本索引至少字段：`version`, `source_commit`, `tag`, `generated_at_utc`, `os`, `DSH`, `node`, `commands`, `passed/failed`, `artifact_sha256`, `asset_url`, `notes`。绝对路径不入库；环境路径用占位符。

## 归档动作（等确认）

### 历史证据（4.0.0/4.0.1 等）

- **不删除**当前 `docs/evidence` 任何文件。先生成总 manifest：路径/大小/SHA-256；按它创建归档包并上传到**对应 Release**（例如 4.0.0 的、没有则协调后补到同 tag 的 release asset，绝不挂到别的版本）。
- 生成 `docs/evidence/README.md` 索引：每轮 → 对应版本/commit → 证据文件清单 root/zips → sha256；说明“历史文件保留在原处（如决定去除，只能在后续版本经审查后）”。
- 只有在归档可下载、可验证、清单完整后，才考虑在**后续维护 PR** 删除/移出主分支历史图片；删除前至少另一个审查者确认。本轮不做删除。
- 历史证据不可被新版本覆盖。若某个证据无法归属版本，标 `unassigned`，不猜。

### 新版本（从 4.0.2 开始）

1. 测试/截图写入临时证据目录。
2. 发布前生成 manifest（SHA-256）+ 摘要；上传 zip 到该草稿/正式 Release 作 asset。
3. 记录 asset URL 与 hash 到 `docs/releases/<version>/evidence-index.md`，提交到同一已打 tag 的 commit（或先打 tag/release 前）。
4. 仓库只带摘要/索引；git history 不继续膨胀。
5. Release 验收 checklist 增加：索引存在、asset 可下载、hash 一致、旧版本索引未改。

## 需要决定的问题

- 每个旧版本的 big evidence 归到哪个 Release（4.0.0、4.0.1、候选审查轮次）？需版本归属表，不能按目录名凭空定。
- 现有 GitHub Release assets 只有 4.0.0 包/kit 和 4.0.1 tarball+sha；没有证据 zip。要不要补传旧版 evidence？补传会改变已发布 Release 资产但不动 tag/source；需确认。
- GitHub Release asset 是否有平台保留/删除策略；若有，索引不能只依赖该 URL，需要本机/其他冷存储副本及 hash 校验。
- 是否可接受把大图放在 Release 附件导致普通用户误把 evidence zip 当安装包？建议文件标题/README 明确“audit evidence only, not installation”。
- 删主分支文件会改 diff/历史可检性；可以只从新版本起停止增加，旧文件原地保留，成本 13 MB 可接受。先索引，不急删。

## 验收/风险

- 归档成功标准：任意索引行可找到实际 asset 与匹配 hash；release tag commit 与索引 source_commit 一致；附件不挂错版本；旧索引不被后续改动。
- 风险：错删证据、附件 owner 将来删除、引用临时本地文件、把敏感路径/用户数据打进证据包。上传前做脱敏扫描；本机 `rhythm.json` / 真实用户数据不得归档。当前证据按既有公开审计材料处理，上传前仍要检查。
- 没有执行归档/删除/改历史。该文件是计划。
