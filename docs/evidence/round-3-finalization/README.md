# Round 3 finalization — evidence index

> Code/test baseline: `c27ce5c93efe5ac1f9c401df004b30e004c4834e`  
> Date: 2026-12-19 (UTC observation start 12:25:37)  
> Platform: Microsoft Windows 10.0.26200, X64  
> Runtime: Node v24.21.0, npm 11.19.0, PowerShell 5.1.26100.9711  
> Clean copy: repository at that commit, copied without `.git` and without `node_modules`.

All logs are complete stdout/stderr for the command named in the row. Exit codes are observed results, not inferred.

## Clean environment and 10 consecutive Windows runs

| Step / command | Exit | Result | Log |
| --- | --- | --- | --- |
| environment capture | n/a | Node v24.21.0 / npm 11.19.0 / Windows 10.0.26200 / X64 | `environment.txt` |
| `npm test` with no `node_modules` | 0 | tests 89, pass 89, fail 0, skipped 0, cancelled 0, todo 0 | `01-no-node-modules-test.log` |
| `npm run check` with no `node_modules` | 0 | 34 Markdown / 247 links / 16 JSON; Ajv engine **vendored offline fallback**; 55 cases 0 diff; 89 pass | `02-no-node-modules-check.log` |
| `npm ci --ignore-scripts --no-audit --no-fund` | 0 | added 6 packages in 984 ms (wall 1.19 s) | `03-clean-npm-ci.log` |
| `npm test` repeated 10 times consecutively after npm ci | 0 × 10 | every round: tests 89, pass 89, fail 0, skipped 0, cancelled 0, todo 0 | `04-windows-test-round-01.log` … `04-windows-test-round-10.log`; `16-windows-10-round-summary.json` |
| `npm run build:check` | 0 | client.js matches source and package version | `14-build-check.log` |
| `npm run check` after npm ci | 0 | 34 Markdown / 247 links / 16 JSON; Ajv engine **npm devDependencies**; 55 cases 0 diff; 89 pass | `15-final-check.log` |
| `node --test tests/interprocess-write.test.mjs` | 0 | tests 6, pass 6, fail 0, skipped 0 | `17-interprocess-write-test.log` |

The 10-round summary JSON has one row per round with `round`, `exit`, `tests`,
`pass`, `fail`, `skipped`, `cancelled`, `todo`, and wall seconds. All values are
read from that round's complete log.

## What is specifically verified

- **Offline Ajv path**: no `node_modules`; check prints
  `Ajv engine: vendored offline fallback (ajv 8.20.0, ajv-formats 3.0.1)`,
  runs 55 schema cases (0 differences), and executes all 89 tests.
- **Installed Ajv path**: after clean `npm ci`, check prints
  `Ajv engine: npm devDependencies (ajv 8.20.0, ajv-formats 3.0.1)` and runs
  the same 55 cases (0 differences) and 89 tests.
- **Concurrency**: the 89-test suite includes 8 barrier-started independent
  writer trials per round; all 10 rounds pass. Each trial asserts exactly one
  `ok` + one `revision-conflict`, final content equals the winner, and every
  backup equals the original. It also includes external-process modification,
  OS lock release after kill, and lock-timeout no-write tests.
- **No accidental assertion weakening**: the backup assertion is tightened
  after the lock is acquired before the first read; see
  [third-round finalization](../../candidate-4.0-round3-finalization.md) and
  [concurrency test report](../../candidate-4.0-round3-concurrency-report.md).
