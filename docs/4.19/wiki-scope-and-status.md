# Soulheart 4.19.0 — Scope and Status (Wiki snapshot, R1 local candidate)

**Version 4.19.0 is a local candidate (R1 revision) and has not been published (2026-12-31); the remote Wiki has not been synced. The public stable release remains 4.18.0.**

<!-- soulheart:module-status:v1
A=implemented
B=partial
C=implemented
D=partial
E=partial
F=implemented
G=partial
H=partial
I=implemented
J=partial
-->

## What this R1 revision adds

- **R1-01 growth and individual continuity**: the Host continuity service is owner-isolated. Baselines, items, snapshots, growth candidates, marks, comparisons, adaptations, rollback and export are stamped per stable fish id with the channel binding generation. Unbound fish cannot read or construct from unowned or other-fish data; previews fail after a fish switch or rebind including A→B→A. Rollback is target-fish only and preserves later independent revisions, locks, deletions and revocations. Old ownerless and old outer-only-owner continuity records are hidden from fish with original bytes kept; there is no owner review UI for continuity in this round. Owner-bound continuity writes are the only automatic H owner-assignment path; owner-management `h.add` stays unowned, and H continuity lookup/id/tombstone and G candidate reads are fish-scoped.
- **R1-02 F autonomy**: F uses its own timer independent of A heartbeat; background start runs A and F concurrently. Policies store `ownerId` and `channelRevision`; preview, apply, start, due, context, pre-model, pre-write and diary writes recheck. Missing owner, rebind, unbind or revocation in flight discards results with zero new diary, candidate, wish or reminder. Duplicate start keeps one timer. Legacy ownerless policies do not run and need explicit preview and re-authorization.
- **R1-03 B sleep and dreams**: sleep-derived state, settings, unresolved sleep, dreams, history, imports/exports and life-choice suppression are keyed by `(workspaceId, ownerId)`. User-shared routine settings are unchanged. Old workspace data stays ownerless and read-only for owner review; fish never inherit it. Cross-fish imports are rejected. Previews capture fish and channel generation. B state is schema v2 after an R1 write; 4.18 rejects v2, and B is unavailable after rollback until re-upgraded to R1. R1 reads v1/legacy formats.
- **R1-04 G, G-contact, autonomous life and A fan-out**: policies store `ownerId` and `channelRevision`; records, candidates, queues, dedupe, budgets and cooldowns are fish-scoped. Only one active policy is allowed per supported scope/global; creating or overwriting for another fish is refused (`g-owner-policy-conflict`, `g-contact-owner-policy-conflict`, `life-owner-policy-conflict`). User-level usage/total ceilings are not multiplied. Legacy ownerless policies and activations are retained but not executed until explicit re-authorization. A heartbeat fan-out requires an activation-owner match; autonomous life requires `activationOwner` and current-owner matches. Source reads recheck before execution and after awaits. B simulated dreams are consumed only when stamped with the same fish.
- **R1-05 F→G timed reviews restored**: G uses the trusted fish owner from its policy for queries, consumption and invalidation, never the `ownerReview` management view. Dedupe and scope keys include the owner. One minimal local reminder, no body copy, once only; one fish cannot see another fish's. Cancellation, revocation, rebinding, silence, invalid source and legacy ownerless reviews fail closed. Real-Host 1-minute A/F timers, restart and F→G reminders passed the R1 35/35 Host script.
- **R1-06 H archives and synthesis**: distinguishes whole-database H backup (local export with inlined attribution), portable archive (versioned attribution table, `manifest.attribution` version 1, default preserved-unverified for the same stable fish id) and share export (redacted owner/session/channel/source identifiers, empty ownership, no grant bindings, grants inactive on import). Import restores ownership one-to-one, never activates or copies reusable authorization and never resurrects deleted items. Ambiguous or unmapped owners stay isolated/unowned; no name matching. Synthesis/derivation verifies same workspace, same owner, active/live/not revoked/not stale; audience is the intersection and cannot widen; mixed/unknown/revoked/deleted sources are refused. Tombstones carry only minimal ownerId/workspaceId attribution, so a legacy unowned tombstone does not block a fish.
- **Downgrade barriers**: F diary state becomes v2 on any R1 save (R1 reads v1 and upgrades on the next save; 4.18 rejects v2). B becomes v2 on R1 writes. G, G-contact, autonomous life, autonomy and continuity local state `schemaVersion` becomes 2 after R1 owner-aware writes (R1 reads v1/v2; policy/snapshot/export formats remain v1). A heartbeat uses ledger version 3 for owner-bound activations (R1 reads v1/v2/v3; 4.18 reads only v1/v2; existing owner-tagged v2 ledgers are upgraded to v3 at load). H SQLite storage `meta.schema_version` becomes 2 only when ownership or grant-binding rows exist; an H database with only owner-management legacy rows stays 1 and 4.18 can read it. H export/package `schemaVersion` stays 1. The barriers engage only on R1 owner-aware writes; legacy-only stores remain readable by 4.18.

## What remains open

- No owner-side per-record claim/import UI; no owner review UI for continuity in this round.
- The H offline CLI does not yet take a target-owner resolver and defaults to preserved-unverified.
- H native-primary versus external-provider defaults and Document Mode C Agent behaviour are unchanged.
- The full 4.20 UI and owner management, and 5.0 items, are not completed.
- J learning notes/directions and the C user mood ledger remain user/owner-shared by design.
- Direct 4.18 rollback of owner-tagged R1 data is hard-blocked module by module (F/H/B/G/G-contact/autonomous life/autonomy/continuity/A heartbeat fail closed); it is not a supported safe recovery path in this round.

## Verification summary

- **Final local check**: the R1 worktree based on commit `67f2c68` (including R1 tests and documentation) passed `npm run check` **1195/1195 (0 failed, 0 skipped)**. R1 includes 47 service/unit tests in six R1 test files (sleep 10, autonomy 14, G/life 7, H archive 6, H write ownership 1, continuity 9), plus the Host two-fish sleep test and the A dynamic v3 test.
- **Real Host**: R1 six-item script **35/35 PASS on both rc.1 and rc.2** (R1-01 6/6, R1-02 5/5, R1-03 6/6, R1-04 5/5, R1-05 3/3, R1-06 7/7, host/setup 3/3); real 1-minute A/F timers, restart, F→G reminder and H archive tests passed. The pre-R1 4.19 candidate produced **9 PASS / 26 FAIL** on the same script.
- **Owner QA and upgrade/rollback**: original owner QA rc.1 **32/32 PASS** on R1; original 19-item legacy-only path **19/19**; R1 owner-tagged 4.18→R1→4.18→R1 chain **71/71**, `unsafeExposure=[]`; 4.19 candidate→R1 **20/20**. After re-upgrade all new F/H/C/B/G/G-contact/life/autonomy/continuity/A data was preserved, legacy bytes unchanged and R1 isolation restored. A→B→A requires re-authorization and data remains intact.
- **Browser/compatibility card and performance**: final-package rc.1/rc.2 badge/compatibility-card rerun and the nine-group performance rerun are recorded in the external R1 delivery receipt; this snapshot does not prefill or claim R1 9/9. Pre-R1 candidate results are history only. The rc.2 first-screen observation is also pre-R1 history.
- **Compatibility matrix**: updated to R1 interim results (Host 35/35 on both, rc.1 owner QA 32/32, upgrade/rollback chains, hard barriers) and notes that final-package reruns are recorded in the external R1 delivery receipt.
- **Direct rollback**: owner-tagged R1 data is hard-blocked by 4.18 module by module with no cross-fish exposure (F `f-diary-state-invalid`, H `h-memory-schema-version-mismatch`, B `sleep-dream-state-invalid`, G `g-state-invalid`, G-contact mutation `g-contact-state-invalid`, life `life-state-invalid`, autonomy `autonomy-state-invalid`, continuity `continuity-invalid`, A `phase: needs-attention` / `reason: ledger-invalid`). It is still not a safe recovery path.

## Rollback boundary

- Direct rollback to 4.18 is not supported as a safe path in this round.
- Before upgrading, create a pre-R1 consistency snapshot covering the DSH profile and `$DSH_HOME/soulheart/` (H SQLite, F diary, B sleep state, F autonomy, G/G-contact/autonomous life, continuity and A heartbeat state).
- Preserve data added after the upgrade; do not delete R1 files or tables. Use an isolated recovery procedure with the pre-R1 snapshot, then install 4.18.0 and read back. Re-upgrading to R1 restores B availability.
- H export/package `schemaVersion` staying 1 is an export-format compatibility fact; it does not make an R1 H database carrying ownership readable by 4.18.
- Manually importing R1 backups or snapshots into 4.18 is not verified safe; do not treat it as a rollback method.

## What this candidate does not claim

- DSH approval still asks every time; central rules never replace module grants, audience, purpose or Host conditions. H/J per-individual sharing stays closed; Q628/Q629/Q632/Q633 remain deferred, Q636 is read-only and Q637 stays closed; Q618 human review stays before 5.0.
- Real models, real QQ, the real approval dialog, real update networking with post-restart readback, the real Desktop profile, non-Windows platforms and long-running behaviour remain unverified.
- R1 final-package performance and browser/compatibility-card reruns are recorded in the external R1 delivery receipt; this snapshot does not prefill or claim R1 9/9. The earlier 9/9 result is not R1 or real-model end-to-end.
- A/C/F/I are implemented; B/D/E/G/H/J are partial. Implementation stage is not enablement, authorization or runtime state.
- No new Q ids are added; PA419-01 through PA419-21 keep their original ids.

## Evidence

See the package [4.19.0 verification record](4.19.0-verification.md), [4.19.0 Release Notes](4.19.0-release-notes.en.md) and [4.19.0 User Guide](4.19.0-user-guide.en.md). R1 service/unit logs, Host/upgrade evidence and interim package identity are tracked in the R1 research directory `C:\Users\gse20\.dsh-qqbot\workspace\a-research\Soulheart-4.19.0-R1-Single-PA-20261231\`; final package identity/SHA and final-package rerun are recorded in the external R1 delivery receipt. The remote Wiki page has not been changed under the current authorization.
