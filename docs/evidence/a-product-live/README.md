# A productization live evidence (DSH 0.3.0-rc.5, Windows)

All runs use a fresh temporary `DSH_HOME`, a throwaway `sdk-minimal` profile, `dsh plugin ... add` linking this repo's Soulheart package, a synthetic session created via `sessionData.create` + a completed `turn/start`/`turn/end` pair (no user or assistant message), and no model call. No real profile, credential, session content or DSH schedule service is used. Temporary homes are removed (`tempHomeRemoved:true`). No Agent is created (`agentCount:0`).

## Review-fix current evidence (tested commit `81efeee`)

`run-20261224054216` (4 real DSH processes) and `reload-20261224054435` (1 process) were recorded **after** the Lumen review fixes, from a clean checkout at `81efeee05803ca43366bf89e301e8b9186fd17aa`. Before the runners created any new evidence file, they captured `testedCommit` and `worktreeStatusAtStart=[]`; each summary, `build-identity.json`, every phase result and the reload result carries the same identity:

- `worktreeAtStart: "clean"`, `testedCommit: 81efeee05803ca43366bf89e301e8b9186fd17aa`
- `runtimeDigest.sha256: 9353af8702f78df12ff3c43ecc494d35340fd67a714b4e4a1857cfdff4afb6b4`, `fileCount: 45`, `installedRealpathMatchesRepo: true`
- roots: package.json, cordis.patch.yml, client.js, icon.svg, src, locale, protocol; definition: sorted relative path + NUL + content + NUL. Tests/scripts/docs are not part of the runtime digest.

The main run has `01-authorize`, `02-restart`, `03-cancel`, `04-old-ledger` all exit 0; old due missed (accepted 0; start view oldDue+2742ms; reconcile audit oldDue+1849ms), next legal due accepted once after 14ms, then pause/restart paused, cancel/revoked, old-ledger restore off/revoked with no timer and no accepted growth. The reload run has duplicateLoad `sameProvider:true, onlyOneTimer:true`, provider disappears on unload, same due after reload accepted once after 13ms, then cancel/revoked. The review-fix report is `docs/4.2/4.2.0-a-review-fix.md`.

## Pre-review baseline evidence (b2f9f8e working tree)

The five sections below are retained from the **pre-review** candidate base `33e283c` plus uncommitted productization changes (`gitDirty:true`), before the A-PROD-01/02 fixes. They are historical baseline, not evidence for the current candidate. `gitDirty` here means "uncommitted candidate", not an unverified external source.

### Primary full-run: `run-20261223201913`

Four real DSH processes, 0.3.0-rc.5, DSH Node 24.22.3 / Electron 44.11.5:

1. `01-authorize`: fresh routine at an awake window; view is `off`, no authorization/timer; an unconfirmed authorize returns `confirmation-required`; a confirmed (dashboard-kind) authorize for the synthetic Host session creates the plan (`soulheart-a-heartbeat-plan-1`), authorization v1, interval 1 minute, anchor at approval, timer armed.
2. `02-restart`: previous process exited with stdin EOF (exit 0) before the due. New process started after old due + 2583ms. Startup reconciliation marks the old callback **missed/overdue, accepted=0** (within the normal 5s window, proving recovery does not use normal grace). The next legal due at oldDue+60s is accepted **3ms** after its due with **one** accepted event; next due is +60s. Then pause: phase `paused`, timer unarmed.
3. `03-cancel`: new process starts in persisted `paused`, timer unarmed (no auto-resume). Cancel gives `status:revoked`, view `off/authorization-revoked`, timer unarmed.
4. `04-old-ledger`: runner restores the pre-cancel ledger snapshot while keeping the host-owned revocation context. New process stays `off/authorization-revoked`, timer unarmed. Old ledger's `authorization.status` is still `paused`, showing that the Host context—not the ledger alone—denies revival.

All phase processes `stdin-eof-exit` code 0; `summary.json` records temporary-home cleanup.

### Reload/duplicate run: `reload-20261223201753`

Single real DSH process, after granting an active interval-1-minute authorization:

- duplicate loader entry (`dsh-whale-soulheart`) created: `sameProvider:true`, `onlyOneTimer:true`, no duplicate service/timer;
- main entry found as `include:soulheart` (name `dsh-whale-soulheart`), removed with its parent intact; provider disappears (`providerAfterRemove:false`) and the old service reference is no longer the provider;
- re-created under its original parent with the original config: new provider instance (`sameProviderAfterReload:false`), same due re-armed; at that due **one** internal event is accepted (delay 16ms; accepted=1), next due +60s; cancel then gives revoked/off.

### Supplemental quiet-window run: `run-20261223200615`

This was the first main live attempt with the 23:00–07:00 routine and local time in the sleep window. After an exit/restart after old due + 2562ms, the old callback was missed/overdue (accepted=0), the next due was **blocked with reason `quiet-window`** (accepted stays 0), and the next due was armed. The test runner correctly refused to mark this run as a successful "accepted" run (`runError` present), so it is retained only as real evidence for A-P04 quiet-window behavior, not as A-P02 acceptance. The primary run above uses an awake window computed from the current local time.

### Run outputs

Each phase has `work/results/*.json`, `*.stdout.log`, `*.stderr.log`, and a `summary.json`; the main run also keeps `routine-config-used.json`, `ledger-before-cancel.json`, and manifest logs. No stdout/stderr errors were seen in the primary/reload runs.

`final-check-275.log` is the full `npm run check` transcript after the review fixes (275 tests / 275 pass / 0 fail, Windows Node 24.21.0). The pre-review 273-test log remains historical.
