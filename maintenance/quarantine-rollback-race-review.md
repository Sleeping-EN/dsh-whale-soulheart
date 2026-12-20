# rollback 删除竞态：风险分析与 quarantine 修复设计

日期：2026-12-20。对象：`bf1cacb` 之后的本地 P0 修复，特别是 `04a7774` 的 `removeStateFileForRollback`。
状态：Lumen 第二轮复核发现的新阻断项已在本地工作树修复；Lumen 第三轮复核认可 quarantine 核心设计，只要求补一个真正的原子替换测试。该测试已补；4.0.2 候选已 bump 并准备，**未 push、未发布，待 Lumen 最终复核**。

## 1. 被指出的竞态（原实现确认）

原 `04a7774` 的 `removeStateFileForRollback`：

```
text = await ops.readFile(canonical, 'utf8');
if (contentRevision(text) !== expectedRevision) return revision-conflict;
await ops.unlink(canonical);      // <-- 读检查之后、删除之前存在窗口
```

`withStateFileLock` 只能协调遵守同一个 Soulheart named-pipe / 进程队列的写入者。外部编辑器、同步盘或别的不合作程序不拿这个锁：

1. Soulheart 在锁内读到 revision == expected；
2. 外部程序替换/改写 `canonical`（新数据）；
3. Soulheart 执行 `unlink(canonical)`，刚写入的新文件被删；
4. 返回 `concurrent-change` 的测试只覆盖“检查前就写了”，覆盖不了第 2 步。

**结论：CONFIRMED，P0 阻断。** 不能把 revision 检查宣传为对任意外部写入者有效。Node 也没有“按内容 hash 条件 unlink”的原子系统调用。

## 2. 修复设计：先隔离，再检查被移动的文件

核心：**不再在内容检查后 unlink 原路径**。

1. 取得现有 per-path 锁（仍只保证合作的 Soulheart 写入者互斥）。
2. 生成唯一同目录名：`${canonical}.rollback-quarantine-${pid}-${8字节随机 hex}`。
3. `rename(canonical → quarantinePath)` —— 同一目录/同一卷上的原子改名（Node `fs.rename` 的常规语义）。这一步先把“路径上此刻实际存在的文件”整体移开；即使外部程序刚替换它，移动的也是新的那个文件。
4. 读取 **quarantinePath** 的实际内容，计算 SHA-256，与 `expectedRevision` 比较。
5. **如果匹配**（确认是本次写入创建的文件）：
   - `unlink(quarantinePath)`，**只删除这个隔离文件，不再碰原路径**。
   - 之后 data-service 用读回确认原路径缺失（ENOENT）→ 才 `restored:true, rollbackWritten:true, rollbackVerified:true`。
   - 若删隔离文件失败：原路径已经缺失（这是要的 rollback 状态），但隔离副本仍在。返回 `ok:true, cleanupPending:true, quarantinePath, rollbackDetail` 让上层在成功状态上带“清理待办”；上层仍读回确认原路径。若原路径同时出现了新文件，则 `restored:false`（不删新文件）。
6. **如果不匹配**（移动的是外部新数据）：
   - 不删除它。尝试用 `link(quarantinePath, canonical)` 恢复：`link` 是**原子 create-if-absent**，若原路径已出现任何文件会失败 `EEXIST`，不会覆盖。
   - link 成功后读回原路径，内容 hash 必须等于隔离内容；确认后才 unlink quarantine 副本。
   - 任一环节失败：**保留隔离文件**并返回 `quarantinePath`，让用户/后续处理可以找回新数据；同时 reason 更具体。
   - 成功放回：`reason:'concurrent-change', externalFileRestored:true`；回滚未成功（`restored:false`），但新文件没有被覆盖。
7. 上层 data-service 继续只在写入/删除成功**且读回验证**后把 `restored` 置 true。新增/传播字段：
   - `restored`（回滚最终状态是否读回确认）
   - `rollbackWritten`、`rollbackVerified`
   - `originalState: 'missing' | 'file'`
   - `reason`（稳定分类）
   - `rollbackDetail`（仅操作系统错误码如 EIO/EACCES，不是 message）
   - `quarantinePath`（需要用户找回文件时提供）
   - `cleanupPending`（原路径已恢复但隔离副本未删）
   - `externalFileRestored`（检测到外部新内容并已放回原路径）

返回码/原因（以 `removeStateFileForRollback` 层）：

| 情况 | code/reason | 原路径结果 | 隔离材料 |
| --- | --- | --- | --- |
| 原文件消失（rename ENOENT） | `not-found` → `restored:false` | 已缺失（非本轮删除） | 无 |
| 隔离 rename 失败（EACCES 等） | `quarantine-failed` + detail | **未动** | 无 |
| 移走但读隔离文件失败 | `quarantine-read-failed` + path | 原路径缺失 | 保留 |
| 隔离内容是外部新数据、成功放回 | `concurrent-change` + `externalFileRestored:true` | 新数据已回原路径 | 已清掉隔离副本 |
| 隔离内容是外部新数据、原路径有新文件 | `quarantine-restore-conflict` + path | 新路径文件保留 | 隔离副本保留 |
| link 恢复失败/验证失败/清理失败 | `quarantine-restore-failed` / `quarantine-restore-verify-failed` / `quarantine-restore-cleanup-failed` + path | 不覆盖已存在的新路径文件 | 保留（除非已确认放回） |
| 匹配文件删隔离失败 | `ok:true, cleanupPending:true, quarantinePath` | 原路径缺失；上层读回后可能 `restored:true` + 清理待办 | 保留，报告位置 |
| 匹配文件删隔离成功 | `ok:true` → 上层读回后才 `restored:true` | 缺失 | 已删 |

`rollbackAfterVerificationFailure` 的 catch 不再把所有异常压成单一 `rollback-failed`：返回 `rollbackDetail`（若是具体 OS code）；隔离/恢复操作自身失败保留各具体安全 code，`reason` 不经 message 拼接，避免泄露路径/私密错误文本。

## 3. 测试（实际运行）

`tests/data-service.test.mjs` 新增 6 条竞态/失败注入（第二轮 5 条 + 第三轮 1 条）；原先 unlink 失败测试改写为 cleanupPending 用例。Lumen 指定窗口的测试包括：

1. **检查后、unlink 前外部创建新文件**：`rollbackOps.unlink` 在真实 unlink 隔离文件前写入 `h.file` 新内容；断言新文件仍在、`restored:false, rollbackWritten:true, rollbackVerified:false`。确保不删新文件。
2. **隔离 rename 前的原位改写**（原测试标题改为 *in-place rewrite...*）：`rollbackOps.rename` 在真正改名之前用 `fsp.writeFile` 改写目标；隔离读使 revision mismatch → link 无覆盖放回、删隔离副本；断言原路径是新内容、`reason:concurrent-change, externalFileRestored:true`，无 quarantine 遗留。该测试只代表原位写入，不代替下面的真实替换。
3. **隔离 rename 失败**：注入 EACCES；原路径文件保持不变，`reason:'quarantine-failed', rollbackDetail:'EACCES'`。
4. **外部新内容放回失败**：隔离读到 mismatch，link 注入 EACCES；隔离文件保留，`reason:'quarantine-restore-failed'`，`quarantinePath` 指向内容仍等于外部新内容，原路径未出现新文件。
5. **放回期间原路径又被新文件占用**：link 前写入另一个 competing 文件再真实 link → EEXIST；两个版本的字节分别保留在原路径和 quarantinePath，`reason:'quarantine-restore-conflict'`，未覆盖。
6. 适配新语义：隔离内容匹配但 unlink 隔离文件失败 → `restored:true, rollbackWritten:true, rollbackVerified:true, cleanupPending:true, rollbackDetail:'EIO', quarantinePath`；原路径 ENOENT，隔离文件内容仍等于写入值。
7. **第三轮补充：真正的原子替换**（`external atomic rename replacement before quarantine is restored without overwriting it`）。先写独立 `external-atomic-replacement.tmp`，在 Soulheart quarantine rename 之前调用 `fsp.rename(temp, h.file)` 覆盖目标；通过 wrapper 记录替换前后 `stat.ino`，断言 ino 改变、临时文件消失，随后继续 quarantine 流程。断言外部新内容 `newerText` 完整留在原路径、mood 正确、无 `rollback-quarantine` 遗留、返回 `restored:false, rollbackWritten:false, rollbackVerified:false, reason:'concurrent-change', externalFileRestored:true` 与实际磁盘一致。

**平台实际结果（本轮）：** Windows 11 家庭中文版 10.0.26200、Node v24.21.0。独立探针与测试内均观察到 `fsp.rename(temp, target)` 成功替换已存在目标（`ino` 改变、temp 消失）。**POSIX 未在本机执行**；因此不把 POSIX rename 语义列为已实际测试，只保留该测试使用 Node 标准 API 的事实；未来 Linux CI/环境跑过后再记录。测试是 service 层故障注入，不是真实外部编辑器或 Desktop UI 集成。

既有正常/无效 JSON/并发/读回失败/RPC 边界测试继续通过。全量 `npm run check`: **115/115 tests**（比 99 基线新增 16：初版 P0 3、Lumen 第一轮后补 7、第二轮后补 5、第三轮后补 1），77 Markdown/422 links/22 JSON，build:check、Schema 55 例通过。

## 4. 原子性与安全边界（必须准确说明）

**本轮已加强：**
- 对“在检查之后、删除之前，外部程序替换/新建原路径”的窗口，不再 `unlink(originalPath)`；隔离 rename 先移走实际文件，再检查其内容。外部新文件不会被按旧 revision 误删。
- 外部新数据若被隔离，使用原子 `link` create-if-absent 放回；原路径已被占据时不覆盖，保留两版本并返回隔离路径。
- 清理隔离文件失败、隔离失败、恢复失败、验证失败都有稳定分类和可定位材料。
- 锁内可合作的 Soulheart 写入者仍由现有 named-pipe/进程队列保证串行。

**仍未保证 / 限制：**
- **不是原子 compare-and-delete**。Node/Windows 没有“hash 等于 X 才 unlink”的原语。
- 如果外部进程已持有被隔离文件的**可写句柄**，在我们的内容读取检查之后通过该句柄改写隔离文件，再被我们 unlink，该新写入仍可能丢失。仅修复了“路径替换”窗口，不对已打开句柄的后续写入作承诺。要彻底闭合需要文件系统/OS 支持的锁或 versioned FS，不属于本补丁。
- 外部程序若持续替换原路径，link restore 会以 EEXIST 失败并保留隔离文件；需要用户按返回路径处理。不是自动成功。
- `link()` 在文件系统不支持硬链接等情况下失败，按恢复失败保留隔离材料；未声称所有 FS 都支持。
- 外部程序可在我们最终读回验证之后立即写入/替换原路径；`restored:true` 是验证时点的结果，不是对未来写入的保证。
- quarantine 文件是普通同目录文件，受文件系统权限约束。恶意/提权进程可改隔离文件，无法防。
- 已有的普通写入回滚路径（用写回旧文本）仍有“读检查—rename 替换”与不取锁外部写入者的传统 TOCTOU 风险；不是本轮新增，也未被本补丁宣称已消除。
- 备份保留/自动清理仍未实现；隔离文件不会自动清理。不能为了清理而删最后恢复材料。真实外部编辑器/Desktop UI 集成、磁盘满/文件系统错误注入、POSIX 运行结果尚未验证。

**结论：** 本轮将 missing-source 回滚从“读后 unlink 存在 TOCTOU”改为更安全的 quarantine + 内容确认 + 无覆盖 restore，并增加明确失败分类/恢复材料；它不是对所有恶意或非合作写入者的绝对并发保证。等待 Lumen 复看和实际复跑，不提前批准或发布。
