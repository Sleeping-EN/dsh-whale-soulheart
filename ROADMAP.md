# Soulheart Roadmap

## Current status

The current stable release is **4.4.0** (released 2026-12-25). Its scope, compatibility notes and user steps are in the [4.4.0 Release Notes](docs/4.4/4.4.0-release-notes.md), [4.4.0 User Guide](docs/4.4/4.4.0-user-guide.md) and [CHANGELOG](CHANGELOG.md). The full history of earlier releases is in the [History archive](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md) and the archived CHANGELOG.

**Next candidate: 4.4.1 documentation maintenance** (in progress; not yet published). It reorganizes navigation, moves historical material out of the npm package and narrows the package allowlist. It does not add runtime capability or change authorization, data formats or module-stage semantics. The current stable release remains 4.4.0 until a separate release is approved. See the [4.4.1 Release Notes](docs/4.4/4.4.1-release-notes.md).

## What we are working toward

- Keep routine, mood and persona tools close to the user's daily life, with local-first data and explicit confirmation before writes.
- Keep optional modules genuinely optional: saving a setting is not authorization; an unavailable or unreadable state is shown as unknown, not as disabled.
- Preserve the history of what was built and why, while keeping the published documentation short enough for a new user to navigate.

## Current scope limits

- A is implemented with its standalone routine configuration and optional, separately authorized internal heartbeat. B, D and E are partially implemented. F is planned; G and H are research.
- I persona and expression is implemented and independent of A/H. C uses two separate, workspace-bound ledgers. Implementation stage is not enablement, authorization or runtime status.
- There is no confirmed feature scope for a version after 4.4.1. Any later version needs its own approved brief.
- Q271–Q300 are design-reviewed topics, not work scheduled by 4.4.1. A possible 5.0 rename is a separate proposal and is not part of this roadmap commitment.
- Real H memory, F diary runtime and G proactive messaging are not current features. Research prototypes (including H-0/H-1) stay outside the package and are not shipped promises.

## How to read progress

Released details are recorded by version in [CHANGELOG.md](CHANGELOG.md) and Release Notes. This file states direction and current limits, not a delivery pledge or internal schedule. For capability stages by module, use [A–I module status](docs/a-h-module-status.md).
