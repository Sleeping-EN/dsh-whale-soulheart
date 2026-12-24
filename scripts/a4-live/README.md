# A4 isolated Host-plugin heartbeat probe

This directory is a **one-off verification fixture**, not a production registration. It checks whether the existing A3 isolation harness can run inside a real DSH Host plugin lifecycle with a real Host timer.

## Run

From a DSH-launched environment (the variables `DSH_NODE_EXECUTABLE` and `DSH_INSTALL_DIR` are set):

```powershell
cd <soulheart checkout>
node scripts/a4-live/run-live.mjs
```

The runner:

- creates a **fresh temporary DSH_HOME** under the OS temp directory;
- initialises a throwaway profile `a4sdk` from the shipped `sdk-minimal` template;
- starts that profile with a temporary `--patch` overlay that inserts only the driver and target plugins;
- uses synthetic A3 authorization/landing files under `docs/evidence/a4-live/run-<stamp>/work`;
- waits for the driver result, closes stdin, verifies process exit, and deletes the temporary DSH profile/home.

It never uses the real `$DSH_HOME` profile, sessions, or schedule tasks. It calls no model. The runner also removes provider credential/endpoint environment variables matching its filter (final run list: empty), and the temporary DSH_HOME contains no credential file. It does not inspect or print real credential values; the pre-mounted SDK-minimal credential/auth components still exist, so this is not an absolute claim about everything those components read. The target plugin imports only `ctx.timer`, `node:fs` and the repo's A3 isolation harness; it never imports `dsh-schedule`, agent, message, or model APIs. Agent count, simulated sink calls, and schedule presence are recorded in the result.

## Code

- `control.mjs` — real Host-timer controller (`ctx.timer.timeout`), A3 harness and in-memory controller registry.
- `plugin.mjs` — Host plugin entry with `inject = ['timer']`; registers cleanup through `ctx.effect` and starts the controller on load.
- `driver.mjs` — runs the seven synthetic lifecycle cases through `ctx.loader.create/remove` and records actual timings, decisions and cleanup.
- `run-live.mjs` — isolated temporary-DSH runner.

The detailed measured result and limitations are in `docs/4.2/4.2.0-a4-live-heartbeat.md`; rc.5 raw evidence is under `docs/evidence/a4-live/run-20261223191347/`, with the rc.4 baseline under `docs/evidence/a4-live/run-20261223185331/`.

## Important measured outcome

After the user-approved 2026-12-24 A3 change, the gate has a fixed 5-second late-delivery allowance (`A3_LATE_DELIVERY_GRACE_MS=5000`), while early callbacks remain `not-due` and late >5s remain `overdue` without catch-up. The rc.5 run recorded **1–8ms** real Host timer delays and **3 allowed synthetic heartbeats** (`allowedTickCount=3`, `simulatedSinkCalls=3`): normal, duplicate-load first instance and reload-new-period. Pause, revoke and quiet produced their own `authorization-paused`, `authorization-revoked`, and `quiet-window` block reasons. Reload reconciliation now uses a recovery-specific gate (A4-02): any positive lateness (even 4ms/2s/5s) is missed instead of being allowed; normal `processDue` keeps the 5s grace. See the report; this remains synthetic-only validation, not A-L2 or production readiness.
