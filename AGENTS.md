# Soulheart repository instructions

These project instructions apply to every session working inside this repository. They supplement, and do not replace, user-level instructions or a direct request.

## Workflow for every update

1. **Read [docs/maintenance/readme-style.md](docs/maintenance/readme-style.md) before updating the homepage or any user-facing documentation.** It is the shared rulebook for `README.md`, `README.en.md`, README images, release notes, and version prompts.
2. Assess the scope. Purely internal changes may leave the README unchanged. When behavior, compatibility, versions, or user-facing entry points change, maintain **both** `README.md` and `README.en.md` together using the same `readme:section` markers and the heading map in the style guide.
3. Keep the README structure fixed: project identity, real experience, quick start, capabilities and roadmap, origin and acknowledgements, community and license. Put full history in `CHANGELOG.md` and Releases, technical details in `docs/`, and tutorials in the Wiki; do not append an old-version introduction to the top of the README.
4. Use `package.json`'s `version` as the version source. When the version changes, update the release link, npm link, install example, source archive link, and release notes for both languages. Preserve historical guide filenames and never rewrite old release records.
5. Run `npm run check` before handing work back. It includes `scripts/check-readme.mjs`, link checks, build checks, and tests; the existing GitHub Actions workflow runs the same command. Use temporary copies for negative tests, never edit real release records to test a check.
6. Do not change runtime logic, A–H responsibilities, permissions, or public repository settings as part of README/homepage maintenance unless the request explicitly authorizes it. Do not push, tag, publish npm/Releases, or change the Wiki without authorization.

Contributors can find the same guidance through [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/publishing.md](docs/publishing.md). If the style guide and a direct request disagree, follow the direct request and record the resulting structural change in the guide and check together.
