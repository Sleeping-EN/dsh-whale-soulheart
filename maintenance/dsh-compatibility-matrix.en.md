# DSH Compatibility Matrix — Soulheart 4.12.0

Date: 2026-12-28. Subject: the released Soulheart 4.12.0 single-PA Guide integration; the DSH compatibility range is inherited from the released 4.11.1 DSH dual-version compatibility patch, and the previous stable release is 4.11.1. Final release tgz identity, machine results and evidence paths are in the out-of-package release receipt and the [4.12.0 verification record](../docs/4.12/4.12.0-verification.en.md).

**Status:** VERIFIED = installed, started and recorded on that real Host; RETAINED = existing support and declaration checked, but not re-run on a real Host in this release; ALLOWED_UNVERIFIED = accepted by the range but not tested per version; UNSUPPORTED = rejected by the version declaration; NEEDS_EVIDENCE = insufficient evidence.

## Current declaration

- `package.json`: `engines.node = ">=22"`, `engines.dsh = "^0.3.0-rc.4 || 0.4.0-rc.1"`.
- DSH installation/activation is decided by `engines.dsh` alone. DSH evaluates compatibility with `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`.
- Real Hosts in this release: DSH **0.3.0-rc.5** and **0.4.0-rc.1** on Windows x64; Host runtime Node.js **v24.22.3**, system Node.js **v24.21.0**. The 0.4 plugin manager resolves versions with `semver 7.8.6`.
- On 0.4, only `0.4.0-rc.1` is added explicitly; this does not claim `0.4.0-rc.2`, final `0.4.0`, `0.4.1` or the whole 0.4 line. On 0.3, range-accepted versions remain supported as before, but range acceptance is not per-version machine verification.

## Version matrix

| DSH version | Windows real Host | `engines.dsh` | Evidence and limits |
| --- | --- | --- | --- |
| 0.2.x, 0.3.0-rc.3 and earlier | Not accepted | Rejected | Below the existing `^0.3.0-rc.4` lower bound; not supported. |
| 0.3.0-rc.4 / Windows | RETAINED; not re-run in this release | Accepted | Existing 0.3 interfaces and range from 4.0.1/4.10 etc. are retained; the final 4.12.0 release package was not installed on this version, and the compatibility range is the same as 4.11.1. |
| 0.3.0-rc.5 / Windows | **VERIFIED** | Accepted | The final 4.12.0 package was used for the Guide short chain, plans, itemised undo and exit verification; base DSH dual-version install/prompt/timer evidence is inherited from 4.11.1 C01–C09. |
| 0.3.0 final and later 0.3.x | ALLOWED_UNVERIFIED | Accepted | The existing `^0.3.0-rc.4` range, with `includePrerelease: true`, still accepts them; no Host installation or runtime test was done for these versions in this release, so no per-version claim is made. |
| 0.4.0-rc.1 / Windows | **VERIFIED** | Accepted | The final 4.12.0 package was used for old-companion adoption, feedback and exit, the R1 fixes, V09 reinstall and new session, the V10 round trip and a multi-directory workspace; base tool, prompt and timer evidence is inherited from 4.11.1 C01–C08. |
| 0.4.0-rc.2, 0.4.0-rc.3, final 0.4.0 | UNSUPPORTED | Rejected | Not accepted by the exact `0.4.0-rc.1` range, nor by the old `^0.3.0-rc.4`; checked with the actual 0.4.0-rc.1 runtime compatibility evaluator. Those versions themselves were not run. |
| 0.4.1-rc.1, 0.4.1, 0.5.0-rc.1 | UNSUPPORTED | Rejected | As above, checked only with the 0.4.0-rc.1 runtime parser. |
| Linux / macOS | NEEDS_EVIDENCE | Range is platform-neutral | No real Host or UI installation evidence on non-Windows platforms in this release; Linux CI unit tests are not Desktop compatibility. |

### C09: inherited actual parser check (4.11.1)

The released 4.11.1 checked the installed DSH 0.4 and 0.3 `dsh-app-boot.evaluatePluginCompatibility` functions (both with `includePrerelease: true`) and the 0.4 `semver 7.8.6` against the same plugin manifest and they agree; 4.12.0 did not change the compatibility range and this round does not repeat that parser matrix:

- The new range retains every tested version accepted by the old `^0.3.0-rc.4` (including rc.4 and rc.5); `0.3.0-rc.3` is rejected under both ranges.
- The new range accepts `0.3.0-rc.4`, `0.3.0-rc.5`, `0.4.0-rc.1`; it rejects `0.4.0-rc.2`, `0.4.0-rc.3`, `0.4.0`, `0.4.1-rc.1`, `0.4.1`.
- Original 4.11.0’s `^0.3.0-rc.4` is not satisfied by the 0.4.0-rc.1 runtime. This explains DSH 0.4 skipping/rejecting original 4.11.0 with `incompatible-version`, and why loosening the declaration cannot replace real runtime verification.
- Evidence remains in the 4.11.1 verification and release records (actual semver 7.8.6, both Host evaluators and row-by-row results for 14 runtime versions). Acceptance of the final 4.12.0 release package on the two real Hosts is recorded in the 4.12.0 verification record and release receipt.

## DSH 0.4 changes and actual Soulheart adaptation

| Change | Actual call sites | Handling and limits |
| --- | --- | --- |
| `workspace` storage v2→v3; `Workspace` has no `path` | Workspace listing, default workspace, session lookup and trusted scopes in `c-mood-workspace.js` | Prefer `workspaceRegistry.environments.mainDirectory(defaultEnvironmentId)`; 0.3 keeps `workspace.path`. The Host’s built-in migration is preserved; `workspace.json` is not rewritten again. |
| Multiple directories per workspace, reordered main directory, multiple workspaces sharing a main directory | Logical workspace id and `workspaceId` in all business ledgers | On first 0.4 load, derive the legacy logical id from the old main-directory hash and persist DSH workspace id → logical id/legacy root in `workspace-bindings.json`; later identity follows the DSH workspace id. Shared main directories, damaged bindings or unresolvable roots fail closed without using or creating a substitute archive. |
| Session membership by DSH workspace id, not by Session’s current directory | `forSession`, `scopes`, `defaultDiaryScope` | On 0.4 resolve only through `resolveBySession` / recorded workspace `sessionIds`; never guess from the current directory. An unrecorded Session does not borrow another workspace archive. 0.3 keeps old behaviour. |
| Timer service key moved to `std:timer` | `pickHostTimer` in `host-timer.js` | Use `std:timer` first and fall back to `timer` on older Hosts; both must expose `.timeout`. Real A authorization and due processing were checked on the 0.4 Host. |
| Changed Cordis event options | Scan for `ctx.on/once` | Soulheart has no such call site; no adaptation is needed and no claim is made about every upstream event behaviour. |
| Tool registration, system-prompt attachment and Session lifecycle | Existing `ctx.inject(['tools'])`, `systemPrompt.section`, Host snapshot and continuity scopes | Business protocols are unchanged; checked on the final real 0.4 Host with tool-execution and prompt-assembly probes, within the scope recorded in the verification record. |
| Real Host context compaction | No Soulheart-owned compactor | Real compaction needs a real paid model and was not run in this release; only prompt assembly and an approximation of a post-compaction state using a new history-free session plus re-assembly after restart are recorded, without claiming real-model compaction results. |

## Upgrade order and boundaries

- **Recommended:** install 4.12.0 on DSH 0.3 → quit the Host → upgrade to 0.4.0-rc.1 → start.
- **Host upgraded first:** 0.4 skips 4.11.0 still declaring `^0.3.0-rc.4` with `incompatible-version`, while the Host itself migrates workspace v2 to v3; install 4.12.0 under 0.4 and restart. First load establishes the identity binding and reads the old archive. Do not use a risk exemption in place of the compatibility fix.
- A `$DSH_HOME` migrated by 0.4 is never handed back to 0.3 for writing; Host-downgrade rehearsals use only an isolated pre-upgrade copy. The 4.11.1↔4.12.0 plugin round trip was completed on an isolated 0.4 instance and is not presented as a Host downgrade; earlier plugin round trips on the old Host remain in the 4.11.1 records.
- New-Host uninstall, restart, reinstall and absence of duplicate prompt attachment are checked separately; old-data IDs/state and final 4.12.0 package identity are in the verification record and release receipt.

## Inherited scope, untested items and non-goals

- Compatibility changes no business permission: existing I/H/F/J/C/A/G consent, data boundaries and user confirmation stay unchanged; `workspace-bindings.json` only associates identity. Upgrade restores no revoked execution authorization and does not automatically rebind untrusted directories.
- 0.3.0-rc.4 was not re-run on a real Host; other 0.3.x, all non-Windows platforms, DSH 0.4.0-rc.2 and later 0.4 versions were not tested and are outside the claim.
- Real context compaction and real cross-model effects remain unverified; V06/Q424 boundaries are unchanged. Q424 stays P00 long-term research; 4.12.0 delivers only the single-PA Guide integration, does not start 4.13 and does not implement long-term branching.
- Natural-language quick phrases remain deterministic keyword matching; 0.4 compatibility does not turn them into general natural-language understanding.
