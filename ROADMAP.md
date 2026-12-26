# Soulheart Roadmap

## Current status

The current development candidate is **4.7.0** (not yet published; G proactive communication phase 1: local reminders, an independent decision interface and synthetic preview). Its scope is in the [4.7.0 Release Notes](docs/4.7/4.7.0-release-notes.md) and [4.7.0 User Guide](docs/4.7/4.7.0-user-guide.md).

The current stable release is **4.6.0** (released 2026-12-26; unified autonomous decisions, F diary and audience privacy). Its scope is in the [4.6.0 Release Notes](docs/4.6/4.6.0-release-notes.md) and [4.6.0 User Guide](docs/4.6/4.6.0-user-guide.md).

The previous stable release is **4.5.0** (released 2026-12-26; dynamic A internal heartbeat with preview, separate authorization, a bounded next due from the routine and authorized C Agent state, explanations, restart reconciliation and a downgrade barrier). Its scope, compatibility notes and user steps are in the [4.5.0 Release Notes](docs/4.5/4.5.0-release-notes.md), [4.5.0 User Guide](docs/4.5/4.5.0-user-guide.md) and [CHANGELOG](CHANGELOG.md).

The earlier stable release is **4.4.1** (released 2026-12-26; documentation governance, navigation and package-slimming patch, with functionality inherited from 4.4.0). Its scope and compatibility notes are in the [4.4.1 Release Notes](docs/4.4/4.4.1-release-notes.md), [4.4.1 User Guide](docs/4.4/4.4.1-user-guide.md) and [CHANGELOG](CHANGELOG.md).

The older **4.4.0** release (2026-12-25; Console card phase 1, per-card fault isolation and I persona management) remains documented in its own release notes; the full history of earlier releases is in the [History archive](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md) and the archived CHANGELOG.

## What we are working toward

- Keep routine, mood and persona tools close to the user's daily life, with local-first data and explicit confirmation before writes.
- Keep optional modules genuinely optional: saving a setting is not authorization; an unavailable or unreadable state is shown as unknown, not as disabled.
- Preserve the history of what was built and why, while keeping the published documentation short enough for a new user to navigate.

## Current scope limits

- A is implemented with its standalone routine configuration, optional separately authorized fixed internal heartbeat, and the 4.5.0 dynamic heartbeat. B, D and E are partially implemented. F is planned; G and H are research.
- I persona and expression is implemented and independent of A/H. C uses two separate, workspace-bound ledgers. Implementation stage is not enablement, authorization or runtime status.
- The 4.5.0 release follows its supplied development brief and the historical Q166 summary supplied in review. Its minimal one-shot adjustment covers modify, accept once, reject and close, with no free-text pressure payload. The complete original Q166 text is still unconfirmed; no additional unwritten terms are claimed. No feature scope after 4.5.0 is confirmed yet.
- Q271–Q300 are design-reviewed topics, not work scheduled by 4.5.0. A possible 5.0 rename is a separate proposal and is not part of this roadmap commitment.
- Real H memory, F diary runtime and G proactive messaging are not current features. Research prototypes (including H-0/H-1) stay outside the package and are not shipped promises.

## How to read progress

Released details are recorded by version in [CHANGELOG.md](CHANGELOG.md) and Release Notes. This file states direction and current limits, not a delivery pledge or internal schedule. For capability stages by module, use [A–I module status](docs/a-h-module-status.md).
