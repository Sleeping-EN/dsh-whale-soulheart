# Round 2 remediation — clean-environment evidence

> Code/test baseline for these runs: `27f3e3e9afcb438a8fc9323cfcff9366b5350fc1`  
> Date: 2026-12-19  
> Environment: Windows, Node v24.21.0, npm 11.19.0, DSH 0.3.0-rc.4  
> Clean copy: repository files from that commit, copied without `.git` or `node_modules`.

Each `.log` file is the complete stdout/stderr captured by the command in its row.
Exit codes are the observed process exit codes; none are inferred.

## Initial reproduction (previous candidate state, before the fix)

On commit `839cf73` copied without `node_modules`:

`npm test` → **exit 1**, `tests 76 / pass 75 / fail 1`. The single failed file was
`tests/schema-consistency.test.mjs`, caused by `ERR_MODULE_NOT_FOUND: Cannot find package 'ajv'`.
This reproduces the independent reviewer's environment result.

- `00-before-fix-reproduction.log`

## After the fix — no node_modules (offline Ajv fallback)

| Command in the clean copy | Exit | Result | Log |
| --- | --- | --- | --- |
| `npm test` | 0 | tests 86, pass 86, fail 0, skipped 0; Ajv cross-check ran from vendor | `01-no-node-modules-test.log` |
| `npm run check` | 0 | 32 Markdown / 234 links / 14 JSON; build:check; schema 55; tests 86 | `02-no-node-modules-check.log` |

There was no `node_modules` directory before these commands. No schema test was skipped.

## Then in the same copy — clean `npm ci`

| Command in the clean copy | Exit | Result | Log |
| --- | --- | --- | --- |
| `npm ci --ignore-scripts --no-audit --no-fund` | 0 | added 6 packages in 971 ms (wall 1.19 s) | `03-clean-npm-ci.log` |
| `npm test` | 0 | tests 86, pass 86, fail 0, skipped 0 | `04-after-npm-ci-test.log` |
| `npm run build:check` | 0 | client.js matches source and package version | `05-after-npm-ci-build-check.log` |
| `npm run check` | 0 | 32 Markdown / 234 links / 14 JSON; all subchecks pass | `06-after-npm-ci-check.log` |

`npm ci` installs the exact pinned `devDependencies` (`ajv 8.20.0`, `ajv-formats 3.0.1`, plus 4 transitive packages). `--ignore-scripts` is used because none of these packages needs install scripts; the package contents and versions come from `package-lock.json`.

## Schema cross-check complete result

- `07-schema-crosscheck-55.json`: full inputs, custom accept/reject, Ajv accept/reject,
  custom error code, standard errors, expected outcomes and engine string.
- Engine: `npm devDependencies (ajv 8.20.0, ajv-formats 3.0.1)`.
- 55 cases, 0 validator differences, 0 expectation failures.

## Interprocess write tests

- `08-interprocess-write-test.log`: 3 tests passed; diagnostic reports the barrier-started
  trial counts for that run. The test only asserts valid outcome/invariants, not that
  every race is caught.
- `09-race-30-trial-observation.json`: a separate 30-trial developer observation using
  the same barrier worker: 15 rounds both writers reported ok; 9+6 rounds had one
  `rename-failed`; 0 rounds returned `revision-conflict`. A second 30-trial run earlier
  in this remediation produced 16 both-ok, 11+3 rename-failed; the reports record both.

These are local developer-run evidence files. They are not an independent review.
