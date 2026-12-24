# A productization live verification

Not a production registration and not loaded by Soulheart's bundle. These are isolated, temporary-DSH verification fixtures for the **formal** `soulheartHeartbeat` service and Host plugin entry.

## Prerequisites

Run from a DSH-launched Windows shell where `DSH_NODE_EXECUTABLE` and `DSH_INSTALL_DIR` are set (DSH 0.3.0-rc.5 for the recorded evidence; Node 24.21 outer, DSH Node 24.22.3). Network is not required for the local package link, though pnpm may print its update notice.

```powershell
cd <repo>
node scripts/a-product-live/run-live.mjs     # fresh temp DSH_HOME, 4 real DSH processes, ~2 min incl. one 60s wait
node scripts/a-product-live/run-reload.mjs   # fresh temp DSH_HOME, duplicate/unload/reload in one process, ~1-2 min
```

Each runner:

- creates a fresh `DSH_HOME` under the OS temp directory and a throwaway profile from the shipped `sdk-minimal` template (`a-product` / `a-product-reload`);
- installs this checkout as a local `dsh plugin add` package into that throwaway profile (never the real profile);
- writes a synthetic awake routine (`sleepAt`/`wakeAt` computed from the current local time) into the temporary `DSH_HOME/soulheart/a-routine.json`;
- starts DSH with a temporary `--patch` overlay that inserts only the test driver;
- uses the real `ctx.timer.timeout` inside Soulheart's formal Host entry; no model, message, Agent, or DSH native schedule call is made;
- closes stdin after the result, waits for process exit, and deletes the temporary DSH_HOME. Output is left under `docs/evidence/a-product-live/`.
- before creating any new evidence file, captures `testedCommit` and `git status --porcelain` (`worktreeAtStart`); after `dsh plugin add`, it hashes the installed package's runtime files (package.json, cordis.patch.yml, client.js, icon.svg, src, locale, protocol; excludes tests/scripts/docs) and records `buildIdentity` with `runtimeDigest`, file count and `installedRealpathMatchesRepo`. The same object is passed via the overlay to every phase and included in driver results and summary, so restart/authorize/pause/cancel records can be checked against one build.

## `run-live.mjs` phases

1. `authorize` — create a synthetic **persisted** session with `sessionData.create` (only a `turn/start`/`turn/end` marker pair, no user/assistant message), verify default off, no-confirmation rejected, then confirm an interval-1-minute activation anchored at approval.
2. `restart` — after the process exits, start a new process after the old due. Reconcile must mark the old callback missed/overdue (accepted 0) even though it is within the normal 5s window; wait to the next legal due and verify exactly one accepted internal event, then pause before its next due.
3. `cancel` — new process starts still paused; cancel revokes; verify off/revoked and timer disarmed.
4. `old-ledger` — restore the pre-cancel ledger (paused) while keeping the host-owned revocation context; new process must stay off/revoked and must not rearm.

`run-reload.mjs` authorizes once, attempts a duplicate loader entry of `dsh-whale-soulheart` (the existing-provider guard makes it a no-op; same provider/one timer), removes the real main entry (`include:soulheart`), recreates it under the original parent, and waits to the same due to verify one and only one accepted internal event after reload; then cancels.

Current review-fix evidence is `run-20261224054216` and `reload-20261224054435` (tested commit `81efeee`, clean tree, runtime digest `9353af87…`). The pre-review runs (`run-20261223201913`, `reload-20261223201753`) remain as historical baseline. `run-20261223200615` is a retained supplemental quiet-window run whose 23:00–07:00 test routine was executing during local sleep time; it proves the real `quiet-window` block but is not a successful accepted-event acceptance run. See `docs/evidence/a-product-live/README.md`, `docs/4.2/4.2.0-a-review-fix.md` and `docs/4.2/4.2.0-a-productization.md`.

## Important

This still does not exercise browser clicks, full Web UI, OS sleep/hibernate, hard kill/power loss, real user sessions/data, real messages, or every 0.3.x version. A `internal-event-accepted` result is local internal evidence, not delivery to a user. The formal route never calls the native `dsh-schedule` service.
