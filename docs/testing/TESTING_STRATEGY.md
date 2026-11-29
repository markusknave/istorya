# Testing strategy

Status: Phase 1 baseline, written 2026-11-29. Layers and suites carry status
labels. Requirements: R-25.1 through R-25.10, R-2.4, R-26.4, R-10.11,
R-14.5.

## Four layers (R-25.1)

| Layer | Scope | Tool | Status |
|---|---|---|---|
| Unit | Core functions: paths, front matter, migrations, settings, AI gate, recovery, versions | `cargo test` in `crates/istorya-core` | IMPLEMENTED (PHASE 1) |
| Integration | Multi-module flows against real fixture projects on disk: create, open, save, migrate, snapshot, recover | `cargo test` with temp project directories | IMPLEMENTED (PHASE 1) |
| End-to-end | Desktop workflows through the interface: onboarding, library, editor, settings, recovery banner | Playwright, suite under `e2e/` | IMPLEMENTED (PHASE 1) |
| Acceptance | Each milestone checked against `docs/requirements/REQUIREMENTS_INDEX.md` IDs | Manual pass recorded in the progress record | PLANNED: the checklist exists, no acceptance pass has been run |

A feature is not done until its tests exist and pass (R-2.4). Placeholder
implementations and sample data presented as features are test failures in
their own right (R-26.4).

## Tool choices

- **`cargo test`.** The workspace builds and tests on this workstation
  (ARCHITECTURE). This is the primary harness for everything in
  `crates/istorya-core`.
- **Playwright.** Used for desktop workflows (R-25.2). The browser adapter in
  `src/platform/browserAdapter.ts` lets the interface run under Playwright
  without the Tauri shell; the shell itself cannot link on this workstation
  (see environment limits). Playwright runs through pnpm.
- **Vitest.** Not configured in the repository as of 2026-11-29. If frontend
  unit tests are added, Vitest is the intended runner; adding it requires a
  manifest script and a CI step, and until then frontend logic is covered
  through Playwright.
- **WebdriverIO Tauri service.** Only if end-to-end coverage of the actual
  Tauri window becomes necessary (R-25.2). Not configured.
- **Robolectric.** PLANNED (PHASE 5) for Android JVM tests (R-25.2), together
  with emulator or device tests for hardware-dependent features. No Android
  toolchain exists on this workstation, so nothing Android runs today.

## Environment limits

- No root, no system C compiler: Zig 0.14.1 under `$HOME/.local/zig` supplies
  the compiler and linker through the wrapper scripts described below.
- No WebKitGTK, GTK, or libsoup development packages: `src-tauri` cannot link
  on this workstation. A shell build job is configured in
  `.github/workflows/ci.yml`; it has not run in this repository yet, so shell
  compilation is unverified.
- No Android SDK or JDK: Android test layers are PLANNED (PHASE 5).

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

- **IMPLEMENTED (PHASE 2):** schema version 1 to 2 migration with a backup,
  index creation, title and body matching, case folding, prefix matching,
  punctuation-only queries, multi-token AND, result limits with a pre-limit
  total, incremental reconciliation, deletion of rows for removed files, and
  project open reindexing. The Playwright suite covers binder search selecting a
  document.
- **PLANNED (PHASE 2):** wiki, relationship, research note, map, and attachment
  indexing; quoted phrases; fielded operators; highlighting with safe markup.
- **PLANNED (PHASE 3):** spoiler filtering before results, counts, and
  suggestions reach a reader-facing surface.
- **PLANNED (PHASE 6):** search latency and index rebuild time at library scale,
  measured on the target hardware.

## Spoiler-leak suite (PLANNED PHASE 3, gate at release)

R-10.11, R-25.4. The suite seeds a hidden subject and walks every channel in
the matrix in `docs/architecture/SPOILER_ENGINE.md` (search, autocomplete,
wiki, counts, graphs, maps, notifications, exports, AI context, plugin API,
caches, background work, structure metadata, author preview). Each test
asserts the subject's name, existence, and content never reach a reader-facing
surface. A confirmed leak blocks release (R-25.10). Until Phase 3 ships, this
suite does not exist and the gate is vacuous; the release checklist keeps the
item visible.

## AI opt-out suite (gate tests IMPLEMENTED PHASE 1, suite PLANNED PHASE 3)

R-14.5, R-25.5. Phase 1 covers the gate: every capability returns
`ai_disabled` while consent is `Unset` or `Disabled`, and onboarding is the
only enable path. The Phase 3 suite extends this to prove complete inactivity:
no runtime initialization, no model loading, no indexing or embeddings, no
background jobs, no plugin AI, and no requests of any kind. The plan is
specified in `docs/architecture/AI_ARCHITECTURE.md`.

## Backup, recovery, corruption, and sync tests

- **IMPLEMENTED (PHASE 1 + PHASE 2):** recovery journal round trip (checkpoint,
  hash comparison, restore offer, deletion on save), version snapshot and
  restore, migration with pre-migration `VACUUM INTO` backup, schema version 2
  migration, and refusal to open a newer schema.
- **PLANNED (PHASE 5, R-25.8):** interrupted writes, database corruption
  detected by `integrity_check` with confirmation before destructive repair
  (R-6.13), conflict preservation, restore of individual files and projects,
  archive and restore of deleted content (R-18.x).
- **PLANNED (PHASE 5):** sync tests: offline edits merged on reconnect,
  both sides of a conflict preserved, connection refusal on certificate
  mismatch (R-17.x).
- **PLANNED (PHASE 6, R-25.8):** cross-platform backup, recovery, and
  migration runs on Windows, macOS, and Linux (R-25.3).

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
| Startup to interactive window | pending baseline | PLANNED (PHASE 6, R-25.6, NFR-PF-3); startup must not initialize AI, sync, or indexing |
| Project open, 50-chapter project | pending baseline | PLANNED (PHASE 6, R-25.6, NFR-PF-1) |
| Chapter load | pending baseline | PLANNED (PHASE 6, R-25.6) |
| Search and wiki queries at library scale | pending baseline | PLANNED (PHASE 6, R-25.6, NFR-PF-5) |
| Memory ceiling for the largest supported manuscript, graph, and map | pending baseline | PLANNED (PHASE 6, R-25.6, NFR-PF-4) |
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

## Accessibility (R-20.1, R-20.2, R-25.7)

- IMPLEMENTED (PHASE 1) as requirements: full keyboard navigation, screen
  reader support, high contrast, scaling, reduced motion, color-blind-safe
  indicators, accessible labels. The Phase 1 settings expose theme, reduced
  motion, and low-resource options.
- Automated accessibility checks run as part of the Playwright suite; the
  specific checker is chosen when the Phase 6 accessibility work starts
  (R-25.7).
- Manual passes with keyboard only and with a screen reader are required
  before release (R-25.7, R-25.10), executed in Phase 6 (R-20.1, R-20.2 are
  phase 1+6).

## Coverage targets (R-25.9)

Coverage is measured with the Rust test harness; the tooling choice lands in
Phase 6. Stricter targets apply to spoiler enforcement, authentication,
transactions, sync, backups, the plugin sandbox, and AI opt-out (R-25.9).
Numeric thresholds are set when Phase 6 defines them; this strategy does not
invent percentages. What holds from day one: every requirement marked
COMPLETED has acceptance tests (R-2.4), and every security mitigation in
`docs/security/THREAT_MODEL.md` names its validation method.

## CI gates (PLANNED, R-27.2, R-25.10)

No workflow files exist under `.github/` as of 2026-11-29. The planned CI
runs: formatting, clippy, the Rust test suite, the Playwright suite, a
dependency audit, vulnerability checks, static analysis, artifact validation,
and release packaging (R-27.2). Release gates before any GitHub Release
(R-25.10): critical tests pass, no unresolved critical or high security
findings, migrations and backups validated, builds produced, spoiler suite
green once Phase 3 exists, and documentation updated to match the release
(R-28.2).
