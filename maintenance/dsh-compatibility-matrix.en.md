# DSH Compatibility Matrix — Soulheart 4.13.0 (local candidate)

Date: 2026-12-28. Subject: the **4.13.0 local candidate** (not yet published; pending independent specialist review); **the public stable release remains 4.12.0**. The DSH compatibility range is inherited from 4.11.1 / 4.12.0; **this candidate does not change the range and has not yet been verified on a real Host**. Final tgz identity, measurements and evidence locations for 4.13.0 are recorded in the out-of-package receipt and the [4.13.0 verification record](../docs/4.13/4.13.0-verification.en.md) (V01–V12 are currently pending). B/D/E remain partially implemented.

**Status:** PENDING = 4.13.0 candidate awaits verification on that Host; VERIFIED = installed, started and recorded on that real Host; RETAINED = existing support and declaration checked, but not re-run on a real Host in that release; ALLOWED_UNVERIFIED = accepted by the range but not tested per version; UNSUPPORTED = rejected by the version declaration; NEEDS_EVIDENCE = insufficient evidence. The latter five labels annotate historical 4.12.0 and earlier records only and are not presented as 4.13.0 candidate acceptance.

## Current declaration

- `package.json` (4.13.0 local candidate): `engines.node = ">=22"`, `engines.dsh = "^0.3.0-rc.4 || 0.4.0-rc.1"`, the same as 4.12.0.
- DSH installation/activation is decided by `engines.dsh` alone. DSH evaluates compatibility with `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`.
- **Real Host verification for the 4.13.0 candidate has not been executed**; this file makes no VERIFIED claim for it. The real Host records from the released 4.12.0 (Windows x64; DSH 0.3.0-rc.5 and 0.4.0-rc.1; Host runtime Node.js v24.22.3, system Node.js v24.21.0; semver 7.8.6) are retained as history below and do not mean 4.13.0 is verified.
- On 0.4, only `0.4.0-rc.1` is declared exactly; this does not claim `0.4.0-rc.2`, final `0.4.0`, `0.4.1` or the whole 0.4 line. On 0.3, range acceptance is not per-version machine verification.

## Real Host status for the 4.13.0 local candidate (pending)

| DSH version | 4.13.0 candidate on a real Windows Host | `engines.dsh` | Evidence and limits |
| --- | --- | --- | --- |
| 0.2.x, 0.3.0-rc.3 and earlier | Not accepted | Rejected | Below the `^0.3.0-rc.4` lower bound; range unchanged. |
| 0.3.0-rc.4 / Windows | PENDING; not re-run for this candidate | Accepted | Existing 0.3 interfaces and range retained; the 4.13.0 candidate has not been installed or run on this version. |
| 0.3.0-rc.5 / Windows | PENDING | Accepted | The task book plans installation, one operation per B/D/E module and an exit short chain; results await evidence. |
| 0.3.0 final and later 0.3.x | PENDING / ALLOWED_UNVERIFIED (historical range) | Accepted | The existing range still accepts them; 4.13.0 has no per-version measurement, so no per-version claim is made. |
| 0.4.0-rc.1 / Windows | PENDING | Accepted | The task book plans the main user flow, legacy-data round trip and upgrade/rollback; results await evidence. |
| 0.4.0-rc.2, 0.4.0-rc.3, final 0.4.0 | UNSUPPORTED (range) | Rejected | Not accepted by the exact `0.4.0-rc.1` range; those versions themselves were not run. |
| 0.4.1-rc.1, 0.4.1, 0.5.0-rc.1 | UNSUPPORTED (range) | Rejected | Same as above; range unchanged. |
| Linux / macOS | NEEDS_EVIDENCE | Range is platform-neutral | No real Host or UI evidence for the 4.13.0 candidate on non-Windows platforms; CI unit tests are not Desktop compatibility. |

4.13.0 candidate evidence placeholders (relative to the local QA root, **not yet filed**): `evidence\host\V01-V12*.json`, `evidence\ui\V09-*.json`, `evidence\final\V12-*.json`, `evidence\automation\final-check.log`. Do not mark “passed” before filing.

### Inherited actual parser check (4.11.1, historical)

The released 4.11.1 checked the installed DSH 0.4 and 0.3 `dsh-app-boot.evaluatePluginCompatibility` functions (both with `includePrerelease: true`) and the 0.4 `semver 7.8.6` against the same plugin manifest and they agree; 4.12.0 and the 4.13.0 candidate did not change the compatibility range, so this round does not repeat that parser matrix:

- The range retains every tested version accepted by the old `^0.3.0-rc.4` (including rc.4 and rc.5); `0.3.0-rc.3` is rejected under both ranges.
- The range accepts `0.3.0-rc.4`, `0.3.0-rc.5`, `0.4.0-rc.1`; it rejects `0.4.0-rc.2`, `0.4.0-rc.3`, `0.4.0`, `0.4.1-rc.1`, `0.4.1`.
- Original 4.11.0’s `^0.3.0-rc.4` is not satisfied by the 0.4.0-rc.1 runtime. This explains DSH 0.4 skipping/rejecting original 4.11.0 with `incompatible-version`, and why loosening the declaration cannot replace real runtime verification.
- Evidence remains in the 4.11.1 verification and release records; real Host acceptance and measurements for the released 4.12.0 are in the history below. None of it automatically counts as evidence for the 4.13.0 candidate.

## Released 4.12.0 real Host record (historical; not 4.13.0 acceptance)

The following was recorded when 4.12.0 was released; the 4.13.0 candidate has not yet re-run these flows on its own final package and real Hosts.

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

## DSH 0.4 changes and actual Soulheart adaptation (checked for 4.11.1/4.12.0)

The 4.13.0 candidate changes none of these call sites or business protocols, but it has not yet been re-run on a real Host.

| Change | Actual call sites | Handling and limits |
| --- | --- | --- |
| `workspace` storage v2→v3; `Workspace` has no `path` | Workspace listing, default workspace, session lookup and trusted scopes in `c-mood-workspace.js` | Prefer `workspaceRegistry.environments.mainDirectory(defaultEnvironmentId)`; 0.3 keeps `workspace.path`. The Host’s built-in migration is preserved; `workspace.json` is not rewritten again. |
| Multiple directories per workspace, reordered main directory, multiple workspaces sharing a main directory | Logical workspace id and `workspaceId` in all business ledgers | On first 0.4 load, derive the legacy logical id from the old main-directory hash and persist DSH workspace id → logical id/legacy root in `workspace-bindings.json`; later identity follows the DSH workspace id. Shared main directories, damaged bindings or unresolvable roots fail closed without using or creating a substitute archive. |
| Session membership by DSH workspace id, not by Session’s current directory | `forSession`, `scopes`, `defaultDiaryScope` | On 0.4 resolve only through `resolveBySession` / recorded workspace `sessionIds`; never guess from the current directory. An unrecorded Session does not borrow another workspace archive. 0.3 keeps old behaviour. |
| Timer service key moved to `std:timer` | `pickHostTimer` in `host-timer.js` | Use `std:timer` first and fall back to `timer` on older Hosts; both must expose `.timeout`. Real A authorization and due processing were checked on the 0.4 Host (4.11.1 evidence). |
| Changed Cordis event options | Scan for `ctx.on/once` | Soulheart has no such call site; no adaptation is needed and no claim is made about every upstream event behaviour. |
| Tool registration, system-prompt attachment and Session lifecycle | Existing `ctx.inject(['tools'])`, `systemPrompt.section`, Host snapshot and continuity scopes | Business protocols are unchanged; 4.11.1/4.12.0 checked tool execution and prompt assembly on a real 0.4 Host; the 4.13.0 candidate has not re-run these probes. |
| Real Host context compaction | No Soulheart-owned compactor | Real compaction needs a real paid model and was not run; only prompt assembly and an approximation of a post-compaction state using a new history-free session plus re-assembly after restart are recorded, without claiming real-model compaction results. |

## Upgrade order and boundaries

- **4.13.0 candidate:** upgrade from the public stable 4.12.0. Back up the DSH profile and `$DSH_HOME/soulheart/` (including the three new state files) first, then install the local candidate in an isolated profile for verification. The compatibility range is unchanged, but real Host acceptance must still be completed per the 4.13.0 verification record; do not reuse 4.12.0 conclusions.
- **Rollback to 4.12.0:** 4.12.0 does not know about and will not proactively clean `sleep-dream-state.json`, `day-plan-state.json` or `date-occasion-state.json`. **Do not expect 4.12.0 to read 4.13-only state**, and do not delete those files just to roll back, since a later upgrade would lose the records. If the old version cannot write back safely, stop that path, restore from backups and disclose it. Exact plugin-management behaviour depends on DSH and must be verified in an isolated profile.
- **DSH 0.3→0.4 (historical order, 4.12.0 record):** recommended install on 0.3 → quit the Host → upgrade to 0.4.0-rc.1 → start. If the Host was upgraded first, 0.4 skips 4.11.0 still declaring `^0.3.0-rc.4` with `incompatible-version` while the Host itself migrates workspace v2 to v3; install the target version under 0.4 and restart. Do not use a risk exemption in place of the compatibility fix.
- A `$DSH_HOME` migrated by 0.4 is never handed back to 0.3 for writing; Host-downgrade rehearsals use only an isolated pre-upgrade copy. The 4.13.0 candidate has not done a Host downgrade or a real Host round trip; those results are pending.
- New-Host uninstall, restart, reinstall and absence of duplicate prompt attachment are also pending for the 4.13.0 candidate; historical 4.12.0 results are in the [4.12.0 verification record](../docs/4.12/4.12.0-verification.en.md).

## Untested items and non-goals

- Compatibility changes no business permission: existing I/H/F/J/C/A/G consent, data boundaries and user confirmation stay unchanged; `workspace-bindings.json` only associates identity. Upgrade restores no revoked execution authorization and does not automatically rebind untrusted directories.
- For the 4.13.0 candidate, real Host, real UI and final-package verification are all pending; B/D/E remain partial; no other 0.4 version or non-Windows platform is claimed.
- Real context compaction and real cross-model effects remain unverified; the V06/Q424 boundary is unchanged. Q424 stays P00 long-term research; 4.13.0 is only this round’s local B/D/E candidate and does not start 4.14 or 5.0.
- Natural-language quick phrases remain deterministic keyword matching; adding three phrases in 4.13.0 does not make this general natural-language understanding, and real-model tool calls are outside this round’s verification scope.
