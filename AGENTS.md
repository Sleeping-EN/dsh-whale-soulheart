# Soulheart repository instructions

These project instructions apply to every session working inside this repository. They supplement, and do not replace, user-level instructions or a direct request.

## Workflow for every update

1. **Read [docs/maintenance/readme-style.md](docs/maintenance/readme-style.md) before updating the homepage or any user-facing documentation.** It is the shared rulebook for `README.md`, `README.en.md`, README images, release notes, and version prompts.
2. Assess the scope. Purely internal changes may leave the README unchanged. When behavior, compatibility, versions, or user-facing entry points change, maintain **both** `README.md` and `README.en.md` together using the same `readme:section` markers and the heading map in the style guide.
3. Keep the README structure fixed: project identity, real experience, quick start, capabilities and roadmap, origin and acknowledgements, community and license. Put full history in `CHANGELOG.md` and Releases, technical details in `docs/`, and tutorials in the Wiki; do not append an old-version introduction to the top of the README.
4. Use `package.json`'s `version` as the package/release-notes source. Resolve the README's public stable entry from the highest bilingual Release Notes pair in `released` status (`scripts/lib/release-info.mjs`): during a candidate, Release/npm links, install example, source archive and current guide in README stay on that public stable version while candidate docs and package version remain separate. On formal release, switch README to the package version. Preserve historical guide filenames and never rewrite old release records.
5. Run `npm run check` before handing work back. It includes `scripts/check-readme.mjs`, link checks, build checks, and tests; the existing GitHub Actions workflow runs the same command. Use temporary copies for negative tests, never edit real release records to test a check.
6. Do not change runtime logic, A–J responsibilities, permissions, or public repository settings as part of README/homepage maintenance unless the request explicitly authorizes it. Do not push, tag, publish npm/Releases, or change the Wiki without authorization.
7. **Release order is fixed (from 4.7.1): 功能验收 → 正式化文案 → 最终打包 → 差异专项复审 → 发布.** Do not skip or reorder these stages. Formalize the release wording/status only after functional acceptance and before final packaging; after final packaging, review only the formalization diff and final tar identity. Once the difference review passes, lock the commit and tar and do not rebuild. See [docs/publishing.md](docs/publishing.md).

Contributors can find the same guidance through [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/publishing.md](docs/publishing.md). If the style guide and a direct request disagree, follow the direct request and record the resulting structural change in the guide and check together.
