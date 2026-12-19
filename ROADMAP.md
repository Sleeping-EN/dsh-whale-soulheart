# Soulheart v4.1 Roadmap — Universal Memory Compatibility

> **Status: pre-release announcement / planning and research only (2026-12-19).** Soulheart v4.1 is not implemented and has no package, tag, release date, runtime code, or validated compatibility claim. The current stable release is **v4.0.0**. The ideas below are a direction for discussion and explicit approval, not shipped behavior.

## Direction

Soulheart v4.1 will focus on **universal memory compatibility and an extensible adapter architecture**.

Every Agent may have its own memory system. Soulheart must not force users to install, replace, or adopt a specific memory plugin. Soulheart should be able to coexist with different Agent memory architectures while preserving user ownership, existing configurations, and explicit permissions.

**Universal** describes the direction, not a promise. Compatibility is demonstrated provider by provider, with the exact provider, adapter, DSH, and Soulheart versions recorded.

## Current baseline — v4.0.0 (released)

Soulheart 4.0.0 is the dual-mode foundation: Document Mode (no DSH) and DSH native Plugin Mode share one protocol. It includes data-source configuration, explicit init/import, migration preview and confirmation, backup and restore, Schema/revision checks, atomic writes, and Windows named-pipe coordination for cooperative writers on the same canonical path.

It has **no memory adapter interface and no memory read/write/injection**. Phase 0 is 0/4, heartbeat management is read-only, and A–H are not all implemented. See the [release](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.0), [Final Release Gate report](docs/candidate-4.0.0-final-release-gate.md), and [A–H status](docs/a-h-module-status.md).

## Core objectives (planned / under research)

### A. Memory system independence

- Do not require a specific memory plugin.
- Do not assume every Agent uses the same memory architecture.
- Do not make Soulheart dependent on a single memory provider.
- Preserve standalone Document Mode functionality.

### B. Adapter architecture

- Design an extensible adapter interface for connecting external memory systems.
- Allow different memory providers to implement their own adapters.
- Keep provider-specific implementation details outside the shared protocol.
- Define capability discovery and compatibility reporting.
- Behave gracefully when an adapter is unavailable or unsupported.

### C. Existing memory preservation

- Do not require users to clear or replace existing memories.
- Do not silently migrate or overwrite external memory data.
- Keep Soulheart data and external memory data distinguishable.
- Any migration or synchronization must be explicit and recoverable.

### D. Permission and data ownership

Define separate permissions for:

- reading memories;
- creating memories;
- updating memories;
- deleting memories;
- injecting memories into Agent context.

No permission is assumed merely because an adapter is connected. [Data ownership and permissions](docs/v4.1-adapter-architecture.md#permissions-and-data-ownership) are part of the proposed architecture; they are not implemented.

### E. Optional integration

- Users without an external memory plugin can still use Soulheart.
- Users with existing memory systems can keep them.
- Integration is optional and configurable.
- A missing or unsupported adapter does not prevent Soulheart from operating independently.

### F. Open ecosystem

- Document the adapter interface.
- Provide examples and conformance tests.
- Allow third-party developers to implement adapters.
- Avoid hardcoding support for one Agent or one memory provider.

## Proposed architecture layers

The full overview and a non-normative capability descriptor example are in [the proposed adapter architecture](docs/v4.1-adapter-architecture.md).

1. **Soulheart shared protocol** — common data structures and contracts.
2. **Adapter Interface** — capability negotiation and permission boundaries.
3. **Provider Adapter** — integration with one specific external memory system.
4. **Soulheart Document Mode** — independent data management.
5. **Soulheart Plugin Mode** — DSH host integration.

Provider-specific behavior must not become mandatory core functionality.

## Proposed delivery gates (not approved scope or dates)

These are discussion gates, not a committed delivery plan. Passing a gate would require explicit approval; a later gate cannot be assumed from an earlier one.

1. **Design and trust model** — define memory-system scope, ownership/provenance, threat model, permission enforcement, and the compatibility report format. No runtime changes.
2. **Interface and conformance** — publish a draft adapter contract, capability report, graceful-degradation rules, example adapters, and conformance fixtures. Still no memory data access by default.
3. **Explicit read integration** — memory reads require separate user-granted permission per provider/scope. Document Mode remains independent. No writes or injection.
4. **Explicit mutations** — create/update/delete/import/synchronization each need their own approval, recoverable semantics, and tests. No silent operations.
5. **Context injection** — separately authorized and scoped; off by default. Never implied by read permission.

Which provider(s), if any, will be the first reference adapter is undecided. No adapter should be considered shipped due to a design document.

## Explicit non-goals

Unless separately approved, v4.1 must not promise:

- universal compatibility with every existing memory plugin;
- automatic synchronization across all Agents;
- automatic import of all external memories;
- automatic memory injection;
- automatic deletion or replacement of external memories;
- full cross-Agent identity or session synchronization.

Compatibility must be demonstrated provider by provider. Planned features must not be described as implemented.

## Relationship to earlier documents

There is no previously approved v4.1 plan in this repository. Some 4.0-era documents — notably [the module guide](docs/modules.md), [Getting started](docs/getting-started.md), and the Phase 0 working assumptions — name `dsh-memory-engine` as an optional F/H dependency. That named-provider assumption conflicts with this provider-agnostic direction and is marked as legacy/pending reconciliation in those documents. It was never implemented in 4.0.0.

This announcement changes documentation only. It does not change the 4.0.0 protocol, runtime code, package version, or release tag.

## Open questions

The unresolved technical questions that must be answered before implementation are listed in [v4.1 Open Questions](docs/v4.1-open-questions.md). They include scope, trust boundaries, capability reporting, data identity and provenance, per-Agent/session scope, revocation, and conformance testing.
