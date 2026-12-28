# DSH Compatibility Matrix — Soulheart 4.13.0 (released)

Date: 2026-12-28. Subject: the **4.13.0 release** (current stable 4.13.0; previous stable 4.12.0; independent R1 review closed findings P1 and P2, and release was authorised by the owner). The DSH compatibility range is inherited from 4.11.1 / 4.12.0 and **unchanged in this release**. RC2 real Host/UI QA remains the inherited baseline and was completed on Windows x64 with DSH **0.4.0-rc.1** (main flow) and **0.3.0-rc.5** (short chain); V02/V03/V11 partially passed with disclosed limits. The 4.13.0 R1 targeted fixes are included (B sleep backfill/in-progress-correction overlap rejection and E monthly-wish explicit-start consistency). The affected V02/V06/V08 paths passed focused on-host revalidation of the pre-formalization R1 final package (P1/P2 targeted regression, not a full PA rerun; see the [4.13.0 verification record](../docs/4.13/4.13.0-verification.en.md)); final formal release package identity, final TGZ hash, final check/pack/publish dry-run records and public-artifact verification are in the out-of-package final release receipt; **RC2 is not the final package**. B/D/E remain partially implemented.

**Status:** VERIFIED = installed, started and recorded on that real Host; RETAINED = existing support and declaration checked, but not re-run on a real Host in this release; ALLOWED_UNVERIFIED = accepted by the range but not tested per version; UNSUPPORTED = rejected by the version declaration; NEEDS_EVIDENCE = insufficient evidence.

## Current declaration

- `package.json` (4.13.0 release): `engines.node = ">=22"`, `engines.dsh = "^0.3.0-rc.4 || 0.4.0-rc.1"`, the same as 4.12.0.
- DSH installation/activation is decided by `engines.dsh` alone. DSH evaluates compatibility with `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`.
- RC2 real Host/UI environment: Windows x64; DSH 0.4.0-rc.1 for the main flow (manual B/D/E, G reminders, Guide, exit and the legacy round trip across the V01–V11 scope) and DSH 0.3.0-rc.5 for the short chain (one real-UI operation each in B/D/E and Guide exit preview/confirm). Isolated DSH homes and synthetic profiles/workspaces; the 4.12.0 formal package was used read-only for the 4.12 stage of the legacy round trip. The V02/V03/V11 coverage limits, defect closure and evidence are in the verification record.
- On 0.4, only `0.4.0-rc.1` is declared exactly; this does not claim `0.4.0-rc.2`, final `0.4.0`, `0.4.1` or the whole 0.4 line. On 0.3, range acceptance is not per-version machine verification.
- RC2 process and assertion evidence: `evidence/RC2-qa-summary.md`, `evidence/phase2-run-0413.json`, `evidence/vmatrix-0413.json`; the final release package and final TGZ identity are not stated in the RC2 records and are in the out-of-package final release receipt.
- **4.13.0 R1 targeted fixes**: the B sleep backfill/in-progress-correction overlap rejection and the E monthly-wish explicit-start consistency check are included; the DSH version range and `engines` are **unchanged**; independent R1 review closed both findings. The affected V02/V06/V08 paths passed focused on-host revalidation of the pre-formalization R1 final package (see the verification record); final formal release package identity, final check/pack/publish dry-runs and public-artifact verification are in the out-of-package final release receipt; the VERIFIED rows below retain inherited RC2 baseline evidence.

## Real Host status for the 4.13.0 release (RC2)

| DSH version | 4.13.0 RC2 on a real Windows Host | `engines.dsh` | Evidence and limits |
| --- | --- | --- | --- |
| 0.2.x, 0.3.0-rc.3 and earlier | Not accepted | Rejected | Below the `^0.3.0-rc.4` lower bound; range unchanged. |
| 0.3.0-rc.4 / Windows | RETAINED; not re-run by RC2 | Accepted | Existing 0.3 interfaces and range retained; the 4.13.0 RC2 tarball was not installed or run on this version. |
| 0.3.0-rc.5 / Windows | **VERIFIED (RC2 short chain)** | Accepted | The RC2 tarball in an isolated home completed one real-UI operation each in B/D/E, Guide exit preview/confirm (prompt injection verified-off) and retained B/D/E state files; see `evidence/short-0413-short030.json`. |
| 0.3.0 final and later 0.3.x | ALLOWED_UNVERIFIED | Accepted | The existing range still accepts them; 4.13.0 RC2 has no per-version measurement, so no per-version claim is made. |
| 0.4.0-rc.1 / Windows | **VERIFIED (RC2 main flow)** | Accepted | The RC2 tarball in an isolated home completed main-flow QA: V01/V04–V10 passed, V02/V03/V11 partially passed with disclosed limits, including a 4.12.0 read-only legacy round trip and real UI. See `evidence/bde-0413-main040.json`, `evidence/ui-scope-0413-main040.json`, `evidence/v0413-verdicts.json` and the verification record. |
| 0.4.0-rc.2, 0.4.0-rc.3, final 0.4.0 | UNSUPPORTED (range) | Rejected | Not accepted by the exact `0.4.0-rc.1` range; those versions themselves were not run. |
| 0.4.1-rc.1, 0.4.1, 0.5.0-rc.1 | UNSUPPORTED (range) | Rejected | Same as above; range unchanged. |
| Linux / macOS | NEEDS_EVIDENCE | Range is platform-neutral | RC2 has no real Host/UI record on non-Windows platforms; CI unit tests are not Desktop compatibility. |

### Inherited actual parser check (4.11.1, historical)

The released 4.11.1 checked the installed DSH 0.4 and 0.3 `dsh-app-boot.evaluatePluginCompatibility` functions (both with `includePrerelease: true`) and the 0.4 `semver 7.8.6` against the same plugin manifest and they agree; 4.12.0 and 4.13.0 RC2 did not change the compatibility range, so this round does not repeat that parser matrix:

- The range retains every tested version accepted by the old `^0.3.0-rc.4` (including rc.4 and rc.5); `0.3.0-rc.3` is rejected under both ranges.
- The range accepts `0.3.0-rc.4`, `0.3.0-rc.5`, `0.4.0-rc.1`; it rejects `0.4.0-rc.2`, `0.4.0-rc.3`, `0.4.0`, `0.4.1-rc.1`, `0.4.1`.
- Original 4.11.0’s `^0.3.0-rc.4` is not satisfied by the 0.4.0-rc.1 runtime. This explains DSH 0.4 skipping/rejecting original 4.11.0 with `incompatible-version`, and why loosening the declaration cannot replace real runtime verification.
- Evidence remains in the 4.11.1 verification and release records; real Host acceptance and measurements for the released 4.12.0 are in the history below; 4.13.0 RC2 results are in its own verification record. They do not substitute for one another.

## Released 4.12.0 real Host record (historical; not 4.13.0 acceptance)

The following was recorded when 4.12.0 was released; the 4.13.0 RC2 real Host/UI acceptance is above, and this history is not 4.13.0 acceptance.

| DSH version | Real Windows Host (4.12.0) | `engines.dsh` | Evidence and limits |
| --- | --- | --- | --- |
| 0.2.x, 0.3.0-rc.3 and earlier | Not accepted | Rejected | Below the existing `^0.3.0-rc.4` lower bound; not supported. |
| 0.3.0-rc.4 / Windows | RETAINED; not re-run in 4.12.0 | Accepted | Existing 0.3 interfaces and range are retained; the final 4.12.0 release package was not installed on this version, and the compatibility range is the same as 4.11.1. |
| 0.3.0-rc.5 / Windows | **VERIFIED (4.12.0)** | Accepted | The final 4.12.0 package was used for the Guide short chain, plans, itemised undo and exit verification; base DSH dual-version install/prompt/timer evidence is inherited from 4.11.1 C01–C09. |
| 0.3.0 final and later 0.3.x | ALLOWED_UNVERIFIED | Accepted | The existing `^0.3.0-rc.4` range, with `includePrerelease: true`, still accepts them; no Host installation or runtime test was done for these versions in 4.12.0, so no per-version claim is made. |
| 0.4.0-rc.1 / Windows | **VERIFIED (4.12.0)** | Accepted | The final 4.12.0 package was used for old-companion adoption, feedback and exit, the R1 fixes, V09 reinstall and new session, the V10 round trip and a multi-directory workspace; base tool, prompt and timer evidence is inherited from 4.11.1 C01–C08. |
| 0.4.0-rc.2, 0.4.0-rc.3, final 0.4.0 | UNSUPPORTED | Rejected | Not accepted by the exact `0.4.0-rc.1` range, nor by the old `^0.3.0-rc.4`; checked with the actual 0.4.0-rc.1 runtime compatibility evaluator. Those versions themselves were not run. |
| 0.4.1-rc.1, 0.4.1, 0.5.0-rc.1 | UNSUPPORTED | Rejected | As above, checked only with the 0.4.0-rc.1 runtime parser. |
| Linux / macOS | NEEDS_EVIDENCE | Range is platform-neutral | No real Host or UI installation evidence on non-Windows platforms in 4.12.0; Linux CI unit tests are not Desktop compatibility. |

## DSH 0.4 changes and actual Soulheart adaptation (4.11.1/4.12.0 and 4.13.0 RC2)

The 4.13.0 RC2 baseline changes none of these call sites or business protocols and completed main-flow QA on a real 0.4.0-rc.1 (V02/V03/V11 coverage limits are in the verification record).

| Change | Actual call sites | Handling and limits |
| --- | --- | --- |
| `workspace` storage v2→v3; `Workspace` has no `path` | Workspace listing, default workspace, session lookup and trusted scopes in `c-mood-workspace.js` | Prefer `workspaceRegistry.environments.mainDirectory(defaultEnvironmentId)`; 0.3 keeps `workspace.path`. The Host’s built-in migration is preserved; `workspace.json` is not rewritten again. |
| Multiple directories per workspace, reordered main directory, multiple workspaces sharing a main directory | Logical workspace id and `workspaceId` in all business ledgers | On first 0.4 load, derive the legacy logical id from the old main-directory hash and persist DSH workspace id → logical id/legacy root in `workspace-bindings.json`; later identity follows the DSH workspace id. Shared main directories, damaged bindings or unresolvable roots fail closed without using or creating a substitute archive. |
| Session membership by DSH workspace id, not by Session’s current directory | `forSession`, `scopes`, `defaultDiaryScope` | On 0.4 resolve only through `resolveBySession` / recorded workspace `sessionIds`; never guess from the current directory. An unrecorded Session does not borrow another workspace archive. 0.3 keeps old behaviour. |
| Timer service key moved to `std:timer` | `pickHostTimer` in `host-timer.js` | Use `std:timer` first and fall back to `timer` on older Hosts; both must expose `.timeout`. Real A authorization and due processing were checked on the 0.4 Host (4.11.1 evidence; carried into the 4.13.0 RC2 main flow). |
| Changed Cordis event options | Scan for `ctx.on/once` | Soulheart has no such call site; no adaptation is needed and no claim is made about every upstream event behaviour. |
| Tool registration, system-prompt attachment and Session lifecycle | Existing `ctx.inject(['tools'])`, `systemPrompt.section`, Host snapshot and continuity scopes | Business protocols are unchanged; 4.11.1/4.12.0 checked tool execution and prompt assembly on a real 0.4 Host; 4.13.0 RC2 used these interfaces again in the real 0.4.0-rc.1 main flow (see the verification record for coverage limits). |
| Real Host context compaction | No Soulheart-owned compactor | Real compaction needs a real paid model and was not run; only prompt assembly and an approximation of a post-compaction state using a new history-free session plus re-assembly after restart are recorded, without claiming real-model compaction results. |

## Upgrade order and boundaries

- **4.13.0 release:** upgrade from the previous stable 4.12.0. Back up the DSH profile and `$DSH_HOME/soulheart/` (including the three state files added in 4.13) first, then install in an isolated profile. RC2 completed real Host/UI acceptance on Windows x64 with 0.4.0-rc.1 (main flow) and 0.3.0-rc.5 (short chain), and completed a 4.12.0→RC2→4.12.0→RC2 plugin round trip in one isolated 0.4 home (V10). The compatibility range is unchanged; V02/V03/V11 limits are in the verification record, the affected V02/V06/V08 paths passed focused on-host revalidation of the pre-formalization R1 final package, and final formal release package identity is in the out-of-package final release receipt.
- **Rollback to 4.12.0:** 4.12.0 does not know about and will not proactively clean `sleep-dream-state.json`, `day-plan-state.json` or `date-occasion-state.json`. **Do not expect 4.12.0 to read 4.13-only state**, and do not delete those files just to roll back, since a later upgrade would lose the records. In V10, the 4.12 stages read only the old rhythm/persona/A routine and real 4.12 integration plan; the new B/D/E files stayed on disk and were read again only after re-upgrading to 4.13. Exact plugin-management behaviour depends on DSH and must be verified in an isolated profile.
- **DSH 0.3→0.4 (historical order, 4.12.0 record):** recommended install on 0.3 → quit the Host → upgrade to 0.4.0-rc.1 → start. If the Host was upgraded first, 0.4 skips 4.11.0 still declaring `^0.3.0-rc.4` with `incompatible-version` while the Host itself migrates workspace v2 to v3; install the target version under 0.4 and restart. Do not use a risk exemption in place of the compatibility fix.
- A `$DSH_HOME` migrated by 0.4 is never handed back to 0.3 for writing; Host-downgrade rehearsals use only an isolated pre-upgrade copy. The 4.13.0 RC2 baseline did not perform a Host downgrade (0.4→0.3) or a cross-version Host migration rehearsal; plugin and data behaviour was verified separately on 0.4.0-rc.1 (main flow) and 0.3.0-rc.5 (short chain).
- The 4.13.0 RC2 baseline completed post-exit Host restart and data retention (V11); uninstall/reinstall are outside this round’s added verification. Historical 4.12.0 results are in the [4.12.0 verification record](../docs/4.12/4.12.0-verification.en.md).

## Untested items and non-goals

- Compatibility changes no business permission: existing I/H/F/J/C/A/G consent, data boundaries and user confirmation stay unchanged; `workspace-bindings.json` only associates identity. Upgrade restores no revoked execution authorization and does not automatically rebind untrusted directories.
- The 4.13.0 RC2 real Host/UI scope is Windows x64 with DSH 0.3.0-rc.5 (short chain) and 0.4.0-rc.1 (main flow); V02/V03/V11 partially passed with disclosed limits; B/D/E remain partial; no other 0.4 version, rc.4 re-run in this round or non-Windows platform is claimed.
- Real context compaction and real cross-model effects remain unverified; the V06/Q424 boundary is unchanged. Q424 stays P00 long-term research; 4.13.0 is this round’s B/D/E release and does not start 4.14 or 5.0.
- Natural-language quick phrases remain deterministic keyword matching; adding three phrases in 4.13.0 does not make this general natural-language understanding, and real-model tool calls are outside this round’s verification scope.
- Final release check/pack/publish dry-runs, package identity, SHA-256, entries and privacy records, together with CI, npm, GitHub Release, Wiki and public-artifact verification, are in the out-of-package final release receipt; this matrix gives no final hash and does not treat RC2 as the final package.
