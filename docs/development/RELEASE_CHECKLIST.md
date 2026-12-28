# Release checklist

Status: procedure. The first release, `v0.1.0`, is published from workflow
run `52339487457`; use this list for every release candidate and every stable
release. Requirements: R-25.10, R-26.7, R-27.2, R-27.4, R-28.1.

The release workflow is `.github/workflows/release.yml`, triggered by tags
`v<version>` that match `package.json`, `src-tauri/tauri.conf.json`, and
`src-tauri/Cargo.toml`. Stable tags use only `v<major>.<minor>.<patch>`; beta
tags include `-beta` or `-rc`; development tags include `-alpha` or `-dev`.
Repository configuration required once: variable `UPDATER_PUBKEY` (the minisign
public key) and secrets `TAURI_SIGNING_PRIVATE_KEY` and
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. The workflow publishes each tagged release
and copies its `latest.json` to the rolling channel release tag
`updater-stable`, `updater-beta`, or `updater-development`. Per-tag release notes
live in `docs/releases/v<version>.md`; the publish job applies that file before
publishing when it exists.

## Version and scope

- [ ] Version in `package.json`, `src-tauri/tauri.conf.json`, and
  `src-tauri/Cargo.toml` agree with the tag.
- [ ] `Cargo.lock` and `pnpm-lock.yaml` are committed and unchanged since review.
- [ ] Changelog lists user-visible changes, fixes, and known issues.
- [ ] No deferred feature is described as shipped. Registry statuses match the
  actual state.
- [ ] Apache-2.0 `LICENSE` and `NOTICE` are present; new assets and dependencies
  have license entries.

## Automated gates

- [ ] `cargo fmt --all -- --check`
- [ ] `cargo clippy --workspace --all-targets -- -D warnings`
- [ ] `cargo test --workspace`
- [ ] `pnpm typecheck`
- [ ] `pnpm build`
- [ ] `pnpm test:e2e`
- [ ] Shell builds on Windows, Linux, and macOS in CI.
- [ ] Android build and device tests pass, when Android is in scope. If not, the
  release notes say so plainly.
- [ ] Dependency audit runs and every high or critical advisory is resolved or
  documented with a decision.

## Data safety

- [ ] Open a project created by the previous release; schema migration runs and
  writes a pre-migration backup.
- [ ] Open a project created by the new release with the previous release; the
  older build refuses it instead of rewriting it.
- [ ] Interrupted write test leaves the previous file readable.
- [ ] Corrupt a copy of a project database and confirm the integrity report names
  the problem without deleting data.
- [ ] Restore a chapter and a whole project from backup in a test project.
- [ ] Recovery journal: kill the app with unsaved text, reopen, restore, and
  confirm no duplicate recovery entry remains.

## Spoiler and AI gates

- [ ] Spoiler-leak suite passes, when Phase 3 exists.
- [ ] AI-off suite passes: every capability refused, no runtime initialisation,
  no model load, no index, no request, plugin AI included.
- [ ] Settings show the real consent state after restart.
- [ ] No telemetry, analytics, crash upload, or background network call exists in
  the dependency tree or application code.

## Final security gateway

- [ ] ARTEX was run against an authorized local or staging target when a web,
  API, Android APK, or native binary surface applies. The allow-list, sandbox
  mode, ARTEX commit or tag, report path, and tested build version are recorded.
- [ ] No unresolved critical or high findings remain. Medium and low findings
  have an owner decision and a remediation date.
- [ ] When ARTEX does not apply or cannot run, the release evidence states why
  and records the threat-model review and manual security checks used instead.

## Accessibility and platform

- [ ] Keyboard-only pass through onboarding, project creation, editing, save,
  recovery, version restore, and settings.
- [ ] Contrast and focus checks on changed screens, light and dark.
- [ ] Screen-reader smoke test on the target desktop platforms, when claimed.
- [ ] Test at 100 percent and 150 percent interface scaling.
- [ ] Windows, Linux, and macOS installers launch and open a project.
- [ ] Android phones and tablets pass the documented matrix, when claimed.

## Artifacts

- [ ] Installers and archives are built from the tagged commit.
- [ ] Checksums are published next to artifacts.
- [ ] Signatures exist for updater packages and `latest.json` merged the Linux,
  Windows, and both macOS targets; publish job `scripts/updater-verify` passes
  for every platform and refuses channel downgrades.
- [ ] Artifacts contain no secrets, test projects, local paths, or build caches.
- [ ] Download and install each artifact once from the release page.

## Publication

- [ ] Release notes state the channel (stable, beta, development).
- [ ] Upgrade and rollback instructions are included.
- [ ] Known limitations match `docs/development/PROGRESS.md`.
- [ ] GitHub Release is published only after the owner or release manager signs
   off.
- [ ] Post-release: verify update check from the previous stable version, test
  declining the update leaves the installed build unchanged, then confirm the
  update on desktop; check the beta and development channel selectors as well.

## Rollback plan

- [ ] Previous artifacts remain available.
- [ ] A failed release is marked in the release notes, not deleted silently.
- [ ] Database migrations in the failed release are reversible or a restore path
  is documented.
- [ ] User-facing instructions for rolling back a project backup are published.
