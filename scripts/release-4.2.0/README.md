# Soulheart 4.2.0 release-preparation checks

These fixtures are not loaded by the plugin bundle. They validate a **release candidate tarball** against a published **4.1.0** tarball using isolated temporary DSH homes. No real user data, profile, credentials, model or messages are used.

## Inputs

- candidate tarball: `npm pack` output for `dsh-whale-soulheart@4.2.0` (the checked tarball is in `release/4.2.0/`);
- prior tarball: `npm pack dsh-whale-soulheart@4.1.0` (published 4.1.0; its `engines.dsh` is exactly `0.3.0-rc.4`);
- DSH rc.4 CLI: this validation uses an isolated `npm install @deepseek-ai/dsh@0.3.0-rc.4` and runs its `lib/bin.js` with the installed DeepSeek Harness Electron binary in Node mode (`ELECTRON_RUN_AS_NODE=1`, Node 24.22.3). The host command in the current app is rc.5.

```powershell
node scripts/release-4.2.0/check-release-consistency.mjs
node scripts/release-4.2.0/run-release-validation.mjs `
  --candidate C:\path\dsh-whale-soulheart-4.2.0.tgz `
  --prior C:\path\dsh-whale-soulheart-4.1.0.tgz `
  --rc4-cli C:\path\dsh-rc4\node_modules\@deepseek-ai\dsh\lib\bin.js `
  --out docs\evidence\release-4.2.0\run-<stamp>
```

## What is checked

- Fresh install on the installed DSH rc.5: official `dsh plugin ... add <candidate.tgz>`, installed package version, dump includes the plugin, real Host boot, 23 Soulheart tools, readiness ok, heartbeat service present with default `off`, no authorization/timer. No routine or settings file is created by install.
- Real upgrade on DSH rc.4 from the published 4.1.0 tarball: old Host boot and readiness; a synthetic legacy `rhythm.json` plus a Document Mode backup and settings are hashed before/after; install candidate over 4.1.0; old data is unchanged; new Host boot, readiness, read-only `soulheart_routine_migration_preview` of the old rhythm with `ok:true`; old data remains unchanged.
- After upgrade: a valid A routine fixture is written; the real `soulheartHeartbeat` service creates a synthetic persisted session, authorizes with dashboard confirmation (active, timer armed), then cancels (off/revoked, timer unarmed). No due is waited for here; the full due/restart evidence is in `docs/evidence/a-product-live/`.
- Rollback: uninstall candidate by adding the real 4.1.0 tarball to the same profile on rc.4; old Host boots, all data files (including A routine and heartbeat files) stay unchanged; the old version reports heartbeat service absent. Reinstall candidate; heartbeat is still `off/authorization-revoked`, timer unarmed, accepted 0. The same data files other than heartbeat audit stay unchanged.
- `release-probe-driver.mjs` is read-only: it lists Soulheart tools, calls `soulheart_readiness`, and optionally `soulheart_routine_migration_preview`. `rollback-driver.mjs` only creates a synthetic session and calls heartbeat authorize/cancel in the temporary home. Both use no model or message.

The runner records tested commit and worktree status **before** creating its evidence directory, tarball SHA-256/size, DSH/Node/npm versions, installed package runtime digest, every stage result and cleanup. Run it from a clean tree for final evidence. The evidence README explains the recorded run.
