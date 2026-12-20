# Soulheart Roadmap — 4.1 Productization (in development)

> **Status update (2026-12-20, scope confirmed):** 4.1 is in development for productization and zero-barrier usability. It is not released and has no package/tag. The current stable release is **v4.0.3**. Confirmed version route: **4.1.0** ordinary-user install / initialize / customize / sustained use; **4.1.x** continues lowering the barrier (onboarding, interaction, errors, recovery, usability); **4.2.0** broader memory capabilities, Memory Bridge, cross-Agent/environment collaboration and memory ecosystem. **Memory Core / Memory Bridge are not 4.1.0 release prerequisites.**
>
> The detailed **Multi-Provider Memory Compatibility** material below is the earlier v4.1 draft, retained for traceability as a **4.2 direction input**; it is not the current 4.1 scope or a public commitment. Public route statements stay high-level; internal planning lives under `docs/4.1/`.

## Archived 4.2 research draft (not current 4.1 scope)

## Baseline: v4.0.0 (released)

Soulheart 4.0.0 ships the dual-mode foundation: independent Document Mode and DSH native Plugin Mode share one protocol, with Data source setup, explicit init/import, migration preview/confirmation, backup/restore, Schema/revision checks, atomic writes, and Windows named-pipe coordination for cooperative writers on one canonical path.

It has **no executable memory-provider integration**. Old F/H documentation/protocol drafts name `dsh-memory-engine` as a dependency, and legacy prompt guides mention `memory_save`/`memory_recall`; `src/` has no memory import, tool, RPC, adapter, store, or permission layer. This audit is in [current memory interface analysis](docs/v4.1-memory-analysis.md). Four-state status in this repository:

- **Implemented (4.0.0):** the dual-mode foundation and state/data safety above. No memory adapter interface.
- **In development:** no v4.1 runtime implementation exists in this repository; this announcement is documentation and design review only.
- **Planned / research:** Soulheart Memory Core, Memory Provider Interface, adapter layer, permission layer, multi-provider behavior and compatibility reporting described below.
- **Not promised:** automatic compatibility with all memory plugins, automatic merge/sync/import/injection/deletion, or any v4.1 delivery date.

## Product direction

Soulheart may provide **its own memory plugin and memory capability**; users should not be required to give up their existing memory plugin to use Soulheart. They should be able to choose:

1. Soulheart's own memory capability directly;
2. retain an existing memory plugin and have Soulheart adapt to it;
3. explicitly configure and authorize a combination of Soulheart and external memory systems.

v4.1 focuses on compatibility among multiple memory providers and an extensible adapter architecture — **not** removing or turning Soulheart's own memory capability into an optional shell. `dsh-memory-engine` is the first existing compatibility object; it is one adapter/provider, not the only allowed memory system. Other providers still require their own adapters and gradual verification.

## Core objectives

- **Soulheart Memory Core:** a first-party memory capability remains available when no external plugin is installed. It must go through the same permission and data-safety boundary as any other provider. This is planned v4.1 work, not present in 4.0.0.
- **Memory Provider Interface:** unify read, create, update, delete, search, classification/metadata, capability declaration/detection, error handling and compatibility reporting. Not every provider supports every operation; unsupported must never be reported as success.
- **Adapter Layer:** one provider-specific adapter maps each external plugin to the interface, handles data/capability/error differences, enforces the permission boundary and reports data source/result. Provider details must not be hardcoded in Soulheart core.
- **Multiple providers:** define default/primary selection, optional per-category routing, duplicate-write prevention, conflict handling, read-only external providers and unavailable-provider degradation. Do not merge or synchronize by default.
- **Permissions:** read, create, update, delete and context injection are separately authorized. A provider connection grants nothing. No unauthorized modification/deletion/export/migration/overwrite/injection of memory.
- **Compatibility detection:** installed ≠ enabled ≠ callable ≠ compatible. Check callable interface, version and capabilities; never infer compatibility from plugin name. Uncallable/unsupported plugins must be shown as such.

The proposed layers, from the direction, are: **Soulheart Memory Core → Memory Provider Interface → Adapter Layer → Provider Implementations → Permission Layer**. See the [proposed adapter architecture](docs/v4.1-adapter-architecture.md); it is not a final implementation contract.

## Initial policy proposals (pending approval)

- Soulheart's own provider is the default for Soulheart-native memory; external providers are opt-in.
- A user can choose a primary provider for new writes. One operation targets one explicit provider; there is no implied broadcast write.
- Different memory categories per provider are a research question, not assumed in the first milestone.
- Do not automatically deduplicate or merge across providers. Preserve provenance and surface conflicts for the user.
- A read-only external provider is allowed with read/search permission only; recall that has write side effects needs a matching permission.
- If a provider is missing/unavailable/unsupported, Soulheart's own memory and Document Mode continue. Do not silently reroute writes.
- If cross-provider search is later supported, show each result's provider/provenance separately; no implied merge.

These are discussion defaults, not approved behavior. See [open questions](docs/v4.1-open-questions.md) and the [interface/versioning proposal](docs/v4.1-interface-contract.md).

## Explicit non-goals

Unless separately approved, v4.1 must not promise:

- automatic compatibility with every existing memory plugin, or calling any plugin without an adapter;
- that every provider supports complete read/write capabilities;
- automatic merging of all memories, automatic synchronization across all providers, or automatic migration of existing data;
- automatic memory injection or automatic deletion/replacement of external memories;
- that Soulheart's own memory capability can be left as an empty fallback.

Compatibility must be demonstrated **provider by provider**, with exact versions and tests.

## Proposed gates (not approved scope or dates)

1. **Design & audit** — approve product direction, interface, default/primary policy, permission model, data ownership and provider scope. No runtime code.
2. **Contract + fake provider** — capability/version contract, negative tests, error semantics, no-success-for-unsupported rules.
3. **Soulheart Memory Core** — first-party provider behind the same interface, usable without external plugins.
4. **dsh-memory-engine@1.0.0 adapter** — first existing compatibility object; version/DSH compatibility verified; read-only first; never treat private storage as an API.
5. **Multi-provider behavior** — explicit primary/per-category choice, provenance, conflicts, read-only external, degradation; no auto merge/sync.
6. **Writes/updates/deletes, then context injection** — each separately granted and tested; injection last, off by default.
7. **Additional providers** — one adapter and conformance matrix at a time, after the own core and existing object pass.

The detailed test strategy and gates are in [testing/implementation plan](docs/v4.1-testing-plan.md). The permission/risk analysis is in [permission & security](docs/v4.1-permission-security.md). The provider-specific interface and versioning proposal is in [interface & version compatibility](docs/v4.1-interface-contract.md).

## Relationship to earlier documents

No earlier approved v4.1 plan existed before the pre-announcement. Some 4.0-era documents name `dsh-memory-engine` as the specified F/H dependency; that named-provider assumption was never an executable integration in 4.0.0. It is a legacy metadata/documentation statement, not a limit on v4.1: `dsh-memory-engine` becomes one provider adapter, while Soulheart also has its own Memory Core. The module guides, Getting started and Phase 0 working assumptions carry historical notes and need eventual reconciliation with this direction.

This announcement changes documentation only. It does not change the 4.0.0 protocol, runtime code, package version or release tag.
