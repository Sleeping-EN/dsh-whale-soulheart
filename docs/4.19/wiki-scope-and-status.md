# Soulheart 4.19.0 — Scope and Status (Wiki snapshot, local candidate)

**Version 4.19.0 is a local candidate and has not been published (2026-12-31); the remote Wiki has not been synced. The public stable release remains 4.18.0.**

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

## What this candidate adds

- C mood: the Agent ledger is now per fish at `dataRoot/<ws>/agents/<fishId>/c-agent-state.json`; the user self-report ledger stays workspace-shared. Agent tools require the currently bound fish; C dashboard RPC takes an explicit validated `ownerId`; previews capture the owner and binding revision and refuse to apply after a fish change or channel rebind. The 4.18 workspace-level Agent ledger is preserved byte-for-byte, never read by owner-mode code and not auto-assigned (owner confirmation is 4.20).
- H memory: an additive ownership layer with `h419_memory_ownership` and `h419_grant_binding`. Agent propose/reinforce need a live channel binding and a grant bound to the same fish, channel key and channel revision; recall, context injection, history and search are ownership-filtered with the existing audience check. Changing fish or channel generation invalidates old grants; A→B→A needs a fresh grant. Legacy rows without ownership stay invisible to Agent paths while owner-side UI and search still see the workspace; candidate dedupe is owner-namespaced.
- F diary: in ownerIsolation mode new entries, reviews and revocations carry `ownerId`; Agent tools derive the bound fish and fail on unbound sessions; view/search/revise/delete/restore/backup/timed reviews are owner-checked; previews re-verify the current fish on apply. Dashboard RPC is owner management (`ownerReview`) and can see all entries for the addressed session including legacy ownerless rows; legacy rows are not visible to fish tools and are not auto-assigned.
- A heartbeat: activations record an `owner` (`ownerId`, `channelRevision`); authorization requires a resolved fish; unbound, rebound or legacy ownerless activations are blocked at delivery/fire time (for example `target-owner-changed`, `owner-authorization-required`); the Host fan-out to autonomous life/J/H/G requires the activation owner to equal the current binding. Legacy 4.18 activations wait for re-authorization (deliberate fail-closed).

## What remains open

- B sleep/dream state and continuity/growth are not yet fully per-fish isolated.
- G, G-contact and autonomous-life policy objects do not yet store a fish owner; the A fan-out is gated, but F autonomy's own timer still reads legacy/unowned F rows and can write ownerless drafts.
- Owner-side per-record assignment/claim flows, B/F/growth legacy assignment, H archive ownership transfer, H synthesis/derivation owner conflicts, H native-primary-versus-external-provider default behaviour, Document Mode C Agent behaviour, the full 4.20 UI/owner management and 5.0 items.
- H ownership is not yet copied into portable archives/share exports; synthesis/derivation inheritance is incomplete.

## Verification summary

- Automated: `npm run check` passes all 1146 tests (0 failed, 0 skipped) on candidate commit bfd77a0.
- Real Host (isolated Windows x64 Web/CLI, synthetic data): the 4.19 owner Host QA passed 32/32 on DSH 0.4.0-rc.1 and 0.4.0-rc.2; the real-package 4.18.0 → 4.19.0 → 4.18.0 upgrade/rollback passed 19/19 on both; candidate badge and compatibility-card readback passed on rc.1 and rc.2.
- Observation: on rc.2 the first panel opening lacked Host version information in the compatibility card; after one refresh it showed the correct partially-verified/pre-release-reference state. This first-screen timing observation is kept for 4.20.
- Performance: measured only on DSH 0.4.0-rc.1 with the deterministic QA local adapter and synthetic data; 9/9 paired targets passed (added Host processing median ≤100 ms, P95 ≤300 ms). Not a real-model end-to-end result; 5.0 re-review is still pending.
- A heartbeat owner binding is covered by unit/service tests only, not by this Host owner QA.

## What this candidate does not claim

- DSH approval still asks every time; central rules never replace module grants, audience, purpose or Host conditions. H/J per-individual sharing stays closed; Q628/Q629/Q632/Q633 remain deferred, Q636 is read-only and Q637 stays closed.
- The performance figures are not real-model end-to-end results; real models, real QQ, the real approval dialog, real update networking with post-restart readback, the real Desktop profile, non-Windows platforms and long-running behaviour remain unverified. Q618 human review stays before 5.0.
- A/C/F/I are implemented; B/D/E/G/H/J are partial. Implementation stage is not enablement, authorization or runtime state.

## Evidence

See the package `docs/4.19/4.19.0-verification.md`, [4.19.0 Release Notes](4.19.0-release-notes.en.md) and the 4.19 research receipt `C:\Users\gse20\.dsh-qqbot\workspace\a-research\Soulheart-4.19.0-Single-PA-20261231` (owner Host QA, upgrade/rollback, badge/compat evidence and performance summary under `qa/evidence/040`, `qa/evidence/042` and `evidence/`). The remote Wiki page has not been changed under the current authorization.
