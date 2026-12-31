# Testing strategy

Status: Updated 2026-12-26. Layers and suites carry status labels. Requirements:
R-25.1 through R-25.10, R-2.4, R-26.4, R-10.11, R-14.5.

## Four layers (R-25.1)

| Layer | Scope | Tool | Status |
|---|---|---|---|
| Unit | Core functions: paths, front matter, migrations, settings, AI gate, recovery, versions | `cargo test` in `crates/istorya-core` | IMPLEMENTED (PHASE 1) |
| Integration | Multi-module flows against real fixture projects on disk: create, open, save, migrate, snapshot, recover | `cargo test` with temp project directories | IMPLEMENTED (PHASE 1) |
| End-to-end | Desktop workflows through the interface: onboarding, library, editor, settings, recovery banner | Playwright, suite under `e2e/` | IMPLEMENTED (PHASE 1) |
| Acceptance | Each milestone checked against `docs/requirements/REQUIREMENTS_INDEX.md` IDs | Manual pass recorded in the progress record | IN PROGRESS: physical Android pairing and sync recorded 2026-12-26; owner sign-off pending |

A feature is not done until its tests exist and pass (R-2.4). Placeholder
implementations and sample data presented as features are test failures in
their own right (R-26.4).

## Tool choices

- **`cargo test`.** The workspace builds and tests on this workstation
  (ARCHITECTURE). This is the primary harness for everything in
  `crates/istorya-core`.
- **Playwright.** Used for desktop workflows (R-25.2). The browser adapter in
  `src/platform/browserAdapter.ts` lets the interface run under Playwright
  without the Tauri shell. The Tauri shell also builds and checks in CI on
  Linux, Windows, and macOS. Playwright runs through pnpm.
- **Vitest.** Not configured in the repository as of 2026-11-29. If frontend
  unit tests are added, Vitest is the intended runner; adding it requires a
  manifest script and a CI step, and until then frontend logic is covered
  through Playwright.
- **WebdriverIO Tauri service.** Only if end-to-end coverage of the actual
  Tauri window becomes necessary (R-25.2). Not configured.
- **Robolectric.** PLANNED (PHASE 5) for Android JVM tests (R-25.2). Runtime
  tests use the headless Docker Android 13 (API 33) x86_64 emulator from
  `~/projects/docker-android`; physical-device and hardware-dependent checks such
  as a real camera remain manual.

## Environment limits

- The workstation has root access through `wsl.exe -u root`; Rust and Zig are
  also installed under `$HOME`. WebKitGTK, GTK, libsoup, JDK 17, and xdotool
  are installed, so the desktop shell links and opens under Xvfb.
- Android SDK 37.0, build tools 37.0.0, NDK 27.3, and JDK 17 are installed under
  `$HOME/.local/android-sdk` and `/usr/lib/jvm/java-17-openjdk-amd64`.
- Android runtime tests use the headless Docker Android 13 emulator from
  `~/projects/docker-android` with `halimqarroum/docker-android:api-33`.
  `android-emulator start|wait|status|stop` is installed in `~/.local/bin`. The
  debug WebView is driven through its CDP socket on port 9222; QR tests use an
  imagefile rear camera. No physical Android device or Robolectric JVM layer has
  run yet.
- The Playwright Chromium browser is installed under `~/.cache/ms-playwright`;
  run `pnpm test:e2e` normally.
- CI (`.github/workflows/ci.yml`) runs Rust format, clippy, and tests; frontend
  typecheck, build, and Playwright; and desktop shell checks on Ubuntu, Windows,
  and macOS.

## Running tests in this environment

Toolchain paths are not on PATH in a bare shell. Use:

```sh
export PATH="$HOME/.cargo/bin:$HOME/.local/bin:$PATH"
```

`$HOME/.local/bin` first provides the `cc` and `c++` wrappers that delegate to
`zig cc` (they normalise the `x86_64-unknown-linux-gnu` target triple rustc
emits). `$HOME/.cargo/bin` provides `cargo`, `rustc`, `rustfmt`, and `clippy`.
With that PATH:

```sh
cargo test --workspace                 # all Rust tests
cargo test -p istorya-core             # core only
cargo fmt --all -- --check             # formatting gate
cargo clippy --workspace --all-targets # lint gate

pnpm install                           # frontend and Playwright deps
pnpm exec playwright test              # end-to-end suite in e2e/
```

If `zig` or `cargo` is not found, the PATH export above is missing. If the
build fails at link time mentioning `webkit2gtk` or `gtk`, the code is in
`src-tauri`, which does not link on this workstation by design; test the core
and the browser-based suite instead.

## Test data policy

- Fixtures are synthetic: invented project titles, made-up names, no real
  manuscripts, no personal data, no credentials, no model weights (R-26.7).
- Test projects are created in temporary directories and removed afterwards;
  tests never write into a developer's configured project directory.
- Fixture projects that exist to prove rejections (malformed manifest, hostile
  paths, unsupported `format_version`) are versioned with the test that uses
  them and labelled as hostile fixtures.
- Sample data is marked as sample data and never presented as a shipped
  feature (R-26.4).
- Test output that includes manuscript text stays local, matching the
  no-telemetry constraint (R-22.4).

## Document index and search tests

R-6.18, R-6.19, R-25.1.

- **IMPLEMENTED (PHASE 2):** schema version 1 to 4 migration with a backup,
  index creation, title and body matching, case folding, prefix matching,
  punctuation-only queries, multi-token AND, result limits with a pre-limit
  total, incremental reconciliation, deletion of rows for removed files, and
  project open reindexing. Wiki entity and relationship search is also
  implemented. The Playwright suite covers manuscript search and a wiki result
  opening from unified search.
- **IMPLEMENTED (PHASE 2/3):** research note, map, and attachment indexing;
  quoted phrases; fielded operators; and reader-filtered results before they
  reach reader surfaces.
- **PLANNED (PHASE 6):** search latency and index rebuild time at library scale,
  measured on the target hardware.

## Wiki and relationship tests

R-8.1 to R-8.6, R-9.1, R-9.6, R-25.1.

- **IMPLEMENTED (PHASE 2):** seeded built-in types, the character profile
  template, template inheritance, custom type creation, duplicate type refusal,
  entity CRUD with aliases and typed field values, author-only field metadata,
  relationship creation and listing from both endpoints, rejection of
  self-relationships and unknown visibilities, and persistence across project
  reopen. Wiki search covers names, aliases, summaries, populated fields, and
  relationship text, with a limit and a version 3 to 4 backfill. Entity type
  edits cover renaming, description changes, duplicate-name refusal, field
  creation, updates, immutable keys, deletion with value removal, search refresh,
  and adding a first field to a built-in type without a template. References cover
  documents, URLs, notes, and passages, document validation, and deletion.
  Mention tests cover name and alias boundaries, overlapping spans, ambiguous
  suggestions, accept and reject status, status preservation across reopen,
  document edits removing mentions, and entity rename refresh. Playwright creates
  a character and a location, saves a profile field, adds a relationship, writes a
  manuscript mention, finds the character through unified search, checks the
  backlink, inserts a Markdown entity link, navigates through it, adds a URL
  reference, reloads, and checks all of it. A second Playwright flow creates a
  custom type, adds a number field, saves an entry value, edits the field label,
  and checks the value after reload. A third flow renames an entry, refreshes a
  stale Markdown link label, reloads it, and opens the entity through a preview
  link. A focus-mode test hides both side panels and restores them with Escape,
  and a layout test hides each panel, checks persistence across reloads, and
  restores both with Reset. Preview tests check the toggle, content, and Escape
  return. A session-statistics test checks the live word delta and goal display. A formatting test checks bold and italic shortcuts; the link flow uses Control+K. The focus test also toggles with Control+Shift+F.
- **IMPLEMENTED (PHASE 2/3):** field validation rules, template editing in the
  interface, entity search, automatic linking, ambiguity handling, rename
  propagation, and visibility filtering for entity, field, relationship, graph,
  map, export, and AI context read paths. Entity history remains open.

## Spoiler-leak suite (IMPLEMENTED, gate at release)

R-10.11, R-25.4. `crates/istorya-core/tests/spoiler_matrix.rs` covers view,
search, exported text, AI context, audit decisions, manual overrides, and
independent profiles. Reader graph and map filters have dedicated tests. The
plugin and cache paths are absent because plugins are post-MVP; the release
checklist keeps the remaining manual audit visible.

## AI opt-out suite (IMPLEMENTED)

R-14.5, R-25.5. Core and Playwright tests prove the consent gate refuses every
capability while consent is `Unset` or `Disabled`, no runtime is initialized,
no index is built, no background job runs, and no request is sent. Plugin AI is
absent because plugin execution is post-MVP.

## Backup, recovery, corruption, and sync tests

- **IMPLEMENTED (PHASE 1 + PHASE 2):** recovery journal round trip (checkpoint,
  hash comparison, restore offer, deletion on save), version snapshot and
  restore, migration with pre-migration `VACUUM INTO` backup, schema version 11
  migration, and refusal to open a newer schema.
- **IMPLEMENTED (PHASE 5):** backup policy and retained full backups, archive
  retention/restore/delete, portable packages, schema migration backups,
  integrity checks, conflict preservation/review/records, and Windows-safe
  project replacement. Full-backup restore/compare and interrupted-write
  coverage remain open.
- **IMPLEMENTED (PHASE 5, R-17.x):** certificate fingerprint mismatch is
  refused; pairing, download, push, and pull run against the host; a two-sided
  change leaves a marked conflict copy; repeated conflict sync reuses that copy;
  conflict review compares, merges, records, refreshes the sync baseline, and
  removes the copy. The full path, including real-payload QR camera scanning,
  ran on the Docker Android 13 emulator on 2026-12-26.
- **IN PROGRESS (PHASE 6, R-25.8):** Windows desktop sync replacement verified;
  cross-platform backup, recovery, and migration runs on Windows, macOS, and
  Linux remain open.

## Performance budgets

This section is the budget record referenced by NFR-PF-1 through NFR-PF-5 and
by AC-27.3 in
`docs/requirements/SOFTWARE_REQUIREMENTS_SPECIFICATION.md`. The first Phase 6
performance run fills every `pending baseline` cell with a measured value on
the target hardware (2023 office laptop, 8 GB RAM class, R-5.1) and states the
measurement method (R-26.4). Until a value is measured, the budget exists but
is not enforced; no figure is asserted here.

| Budget item | Value | Status |
|---|---|---|
| Startup to interactive window | Windows 11 smoke 83 ms; target laptop pending | Smoke baseline recorded 2026-12-28; startup must not initialize AI, sync, or indexing (R-25.6, NFR-PF-3) |
| Project open, 50-chapter project | pending target hardware; dev baseline 45.8 ms | Dev baseline recorded 2026-12-26; target hardware pending (R-25.6, NFR-PF-1) |
| Chapter load | pending target hardware; dev baseline 3.2 ms | Dev baseline recorded 2026-12-26; target hardware pending (R-25.6) |
| Search and wiki queries at library scale | pending target hardware; dev search 4.5 ms, wiki 1.1 ms | Dev baseline recorded 2026-12-26; target hardware pending (R-25.6, NFR-PF-5) |
| Memory ceiling for the largest supported manuscript, graph, and map | Windows 11 idle smoke 435.1 MiB combined; largest-project ceiling pending | Smoke baseline recorded 2026-12-28; long-session and largest-data ceiling pending (R-25.6, NFR-PF-4) |
| Keystroke-to-paint latency under background load | qualitative: editor stays interactive | Binding now (NFR-PF-2, R-5.6) |
| CI minutes per week | pending baseline; overruns trigger a workflow review | PLANNED (PHASE 6, AC-27.3, R-27.3) |

Timing contracts that already exist and are enforced by tests:

| Budget | Value | Source |
|---|---|---|
| Autosave trigger | 5 seconds of inactivity | R-21.1 |
| Recovery checkpoint | 1 second idle, at most once per 5 seconds while typing | DATA_FORMAT |
| Version snapshot throttle | 1 per document per 60 seconds, unless the save is explicit | DATA_FORMAT |
| SQLite busy timeout | 5000 ms | DATA_FORMAT |
| Background work | Never blocks the active editor | R-5.6 |

 Phase 6 measurement also covers autosave, wiki, maps, graphs, database
 operations, and indexing (R-25.6), and publishes the thresholds that future
 releases are gated on.

Development baseline measured on 2026-12-26 in a WSL2 Linux x64 environment
with `cargo test -p istorya-core --test performance -- --nocapture` in the debug
profile: writing 49 chapters 2278.2 ms, opening a 50-chapter project 45.8 ms,
reading a chapter 3.2 ms, searching 49 documents 4.5 ms, and wiki query 1.1 ms.

Windows 11 target measurement on 2026-12-28 with the installed release build
`Istorya.exe` and WebView2 runtime `159.0.4402.78`: native process creation to a
responsive main window took 83 ms; after three seconds idle the shell and its
six WebView2 processes used 435.1 MiB total working set (35.0 MiB shell, 400.1
MiB WebView2). These are single-session smoke measurements, not long-session
memory and search-at-library-scale benchmarks.

## Accessibility (R-20.1, R-20.2, R-25.7)

- IMPLEMENTED (PHASE 1) as requirements: full keyboard navigation, screen
  reader support, high contrast, scaling, reduced motion, color-blind-safe
  indicators, accessible labels. The Phase 1 settings expose theme, reduced
  motion, and low-resource options.
- `e2e/accessibility.spec.ts` verifies light and dark theme color tokens against
  a 4.5:1 contrast threshold for body, muted, panel, accent, success, warning,
  and error text, checks the workspace has no horizontal document overflow at
  150% root text scaling, drives onboarding, project creation, manuscript
  editing, saving, the settings screen, draft recovery, and version restore with
  Tab, arrow keys, and Enter only, and checks the accessibility tree exposes
  names for interactive controls in onboarding, the workspace, and settings.
- Manual passes with a screen reader and platform-specific keyboard review are
  required before release (R-25.7, R-25.10), executed in Phase 6 (R-20.1,
  R-20.2 are phase 1+6).

## Coverage targets (R-25.9)

Rust coverage is collected in CI with `cargo llvm-cov --workspace
--fail-under-lines 80` and uploaded as an `lcov.info` artifact.
`scripts/check-rust-coverage.mjs` enforces critical-file line thresholds:
`ai.rs` 90%, `ai_manager.rs` 75%, `backup.rs` 85%, `db.rs` 65%, `map.rs` 80%,
`portable.rs` 65%, `reader.rs` 75%, `settings.rs` 75%, `sync.rs` 85%, and
`updater.rs` 90%. Frontend coverage is collected during Playwright runs by
`monocart-reporter`, uploaded as `frontend-coverage`, and enforced in
`playwright.config.ts` at 60% statements, 60% lines, 50% branches, and 52%
functions over application TypeScript sources, with stricter line targets of
75% for `readerExport.ts`, 80% for `localLanguage.ts`, and 90% for `textPdf.ts`.
The plugin sandbox is post-MVP and has no executable paths to measure. Every
requirement marked COMPLETED has acceptance tests (R-2.4), and every security
mitigation in `docs/security/THREAT_MODEL.md` names its validation method.

## CI gates (IMPLEMENTED BASELINE, R-27.2, R-25.10)

`.github/workflows/ci.yml` runs Rust format, clippy, tests, and coverage;
frontend dependency audit, typecheck, build, and Playwright; Rust dependency
audit via `cargo audit`; and desktop shell format and clippy checks on Ubuntu,
Windows, and macOS.
`scripts/validate-release-artifacts.sh` (`pnpm release:validate`) validates APK
hashes, signatures, ABI contents, and the Windows executable when built.
`.github/workflows/release.yml` runs release preflight checks on version tags and
packages desktop bundles on Windows, Linux, and both macOS architectures through
`tauri-action`. It publishes GitHub Releases, uploads signed updater artifacts,
and copies each merged `latest.json` to the rolling `updater-stable`,
`updater-beta`, or `updater-development` channel release. Before publishing, the
publish job runs `scripts/updater-verify` to verify each platform minisign
signature against `UPDATER_PUBKEY`, bind the signed version to `latest.json`, and
reject a channel downgrade against the previous channel manifest. Settings tests
 cover channel selection, manifest changes, explicit confirmation, declining
 without installation, and channel persistence. Static-analysis hardening beyond
 clippy, the first tagged release, and coverage reporting are complete; manual
 updater verification and ARTEX security evidence remain open. Release gates for
 each release candidate (R-25.10): critical tests pass, no unresolved critical or
 high security findings, migrations and backups validated, builds produced,
 spoiler suite green, and documentation updated to match the release (R-28.2).
