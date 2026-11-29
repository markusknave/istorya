# Development progress

Last updated: 2026-11-29.

## Milestone status

| Phase | Status | Evidence |
|---|---|---|
| 1. Core foundation | In progress | Core builds and tests pass; shell authored, not linked here; Android absent |
| 2. Writing and knowledge | Not started | Rich text, wiki, linking, search are absent |
| 3. Story intelligence and spoiler protection | Not started | Schema reservations and specifications only |
| 4. Visual worldbuilding | Not started | None |
| 5. Portability and customization | Not started | None |
| 6. Stabilization and release | Not started | None |

Phase 1 is not complete. The deliverable describes a working application
foundation with desktop and Android structure. The core foundation works, the
desktop shell cannot be verified on this workstation, and no Android project
exists yet.

## Implemented in this milestone

### Project and storage

- `Project::create`, `Project::open`, and `Project::list_projects` with
  `istorya.yaml`, format version checks, and refusal of newer formats.
- Per-project SQLite database with schema version 1, WAL, foreign keys, migration
  transaction, pre-migration `VACUUM INTO` backup, and integrity check.
- Markdown manuscript tree: book, chapter, optional scene, YAML front matter,
  stable UUIDs, display order, title validation.
- Front matter and file name IDs must match; mismatches are reported and skipped.
- Atomic writes through a temporary file, flush, rename, and directory sync.
- Path containment checks that reject absolute paths, parent segments, and
  symlink escapes.

### Writing workflow

- Three-panel workspace: binder, writing surface, inspector.
- Chapter and scene creation from the binder.
- Word and character counts, reading-time estimate, save state.
- Autosave after the configured idle interval (default five seconds).
- Recovery checkpoint after 1.5 seconds of idle editing; unsaved drafts are
  listed after a restart and can be restored or discarded.
- Version snapshots on change, throttled to one per minute, plus forced snapshots
  on restore. History list and restore in the inspector.

### Settings and privacy

- Settings file with theme, project folder, autosave interval, low-resource mode,
  reduced motion, onboarding state, and AI consent.
- Central `AiGate` with `Unset`, `Enabled`, and `Disabled`. `Unset` and `Disabled`
  refuse every capability and runtime initialisation.
- No AI runtime, model loader, network client, telemetry, or crash upload exists
  in this codebase.

### Interface

- Onboarding: theme, project folder, explicit AI choice, project creation.
- Library: project list with word counts and recent activity, new-project form.
- Settings screen with immediate save and status.
- Renewly-derived token system, light and dark themes, reduced motion, keyboard
  focus styles, labelled controls.

### Documentation

- Requirements index with R-IDs and MVP phase mapping.
- Software requirements specification covering all 29 directive sections.
- Architecture, data format, and five ADRs.
- Development roadmap, MVP acceptance checklist, post-MVP roadmap.
- Future Implementation Registry: 58 entries, YAML and Markdown generated from
  one data source.
- Threat model, AI architecture, spoiler engine, plugin SDK, testing strategy.
- Build, installation, and user guides, release checklist, README, NOTICE,
  Apache-2.0 license, documentation index.

## Test results

Commands run on 2026-11-29 in this repository.

| Check | Result |
|---|---|
| `cargo test --workspace` | Pass: 13 unit tests, 14 integration tests, 0 failed |
| `cargo clippy --workspace --all-targets -- -D warnings` | Pass, no warnings |
| `cargo fmt --all -- --check` | Pass |
| `pnpm typecheck` | Pass |
| `pnpm build` | Pass; 261 kB JavaScript, 19 kB CSS before gzip |
| `pnpm test:e2e` | Pass: 5 Playwright tests |

Core tests cover:

- Project creation layout, starter book and chapter, manifest, database.
- Save and reload, word counts, atomic write leftovers.
- Version creation, throttling, forced snapshots, restore.
- Recovery across process restart, identical-content cleanup, restore, discard.
- Scene creation order and list projections.
- Non-empty target refusal, missing manifest, newer format version, nonstandard
  format v1 paths.
- Word counts in the project library.
- Unknown document and checkpoint errors.
- Settings round trip, autosave clamping, empty project folder refusal.
- AI gate denies all capabilities and runtime initialisation for `Unset` and
  `Disabled`, and allows them only for `Enabled`.
- Path rejection for parent and absolute segments.
- Front matter splitting, BOM and CRLF handling, malformed front matter.

Playwright tests cover onboarding, save across reload, recovery restore after a
reload with autosave deferred, chapter and scene creation, reopening an existing
project folder, and AI consent switching.

## Build status

- Rust core: builds and tests with Rust 1.100.1 on Linux, using Zig 0.14.1 as the
  C compiler and linker because the workstation has no system `cc`.
- Frontend: builds with Vite 7.
- Tauri shell: authored against Tauri 2, not compiled here. WebKitGTK development
  libraries, `pkg-config`, and root access are absent. CI installs the libraries
  and runs `cargo check --manifest-path src-tauri/Cargo.toml`.
- Android: no SDK, NDK, or JDK. Not built or tested.
- Packaged installers: none. This is not a release.

## Requirements addressed

| Requirement | Status |
|---|---|
| R-1.1, R-1.4 | Partial: offline core, no telemetry, no paid services; distribution not set up |
| R-2.1 to R-2.5 | Partial: records exist; no acceptance pass has been run |
| R-3.1 to R-3.4, R-3.8 | Implemented for Phase 1 scope |
| R-4.1 to R-4.5 | Partial: one profile, workspaces, project library, folder settings, onboarding; native folder picker absent |
| R-6.1 to R-6.13 | Partial: storage, IDs, transactions, migrations, integrity, recovery; external change monitoring and search absent |
| R-6.16, R-6.17 | Implemented: relative paths and format version |
| R-7.1 | Partial: three panels; resize, tabs, split views, saved layouts absent |
| R-7.8 | Implemented: inspect and restore versions |
| R-20.1, R-20.2 | Partial: keyboard focus, labels, contrast, reduced motion; shortcut editor absent |
| R-21.1 to R-21.3 | Partial: autosave and recovery; local diagnostics report UI absent |
| R-25.1 | Partial: unit, integration, and end-to-end layers exist; acceptance tests absent |
| R-27.1 | Implemented: Apache-2.0, NOTICE, dependency license notes |

## Security findings and review status

- AI consent is enforced in the core, not only in the interface. Tests prove
  refusal for every capability and zero runtime initialisations.
- Path containment is implemented and unit tested. Symlink escape is covered by
  code inspection but has no test with an actual symlink.
- Writes are atomic; the failure path leaves the previous file.
- SQLite statements use parameters. No dynamic SQL built from user input exists.
- SQLite backup paths are escaped because `VACUUM INTO` takes a literal.
- The recovery journal stores plaintext drafts. This is documented, and project
  encryption is registered as FI-011.
- The three external security resources from R-22.1 were not installed or
  executed. Their availability, instructions, and safety must be verified before
  use. No third-party skill was run.
- No security audit has been performed. The threat model is a plan.

## Limitations

1. The Tauri shell has not been compiled or launched. Command signatures and
   configuration follow Tauri 2 interfaces, but that is not proof.
2. No Android project exists. Mobile requirements are unimplemented.
3. Folder paths are typed. The native directory picker is not wired.
4. There is no single-instance or project lock. Two app instances can open the
   same project and race.
5. External file changes are not watched. Edits made outside Istorya appear only
   after reopening.
6. The library scan reads every Markdown file to compute word counts. Large
   projects will be slow until indexing lands.
7. Version snapshots contain the document body. Front matter is recorded in the
   database row and the document header is rewritten on restore.
8. The browser adapter is a test harness with localStorage persistence. It does
   not touch disk and is not a second product.
9. Low resource mode is stored but has no behavior yet.
10. There are no crash diagnostics logs or a copyable report screen.

## Next milestone

Phase 2: rich-text editing, chapter and scene statuses, wiki entity types and
fields, templates, relationships, automatic entity linking, canon branches, and
unified search. The first concrete step is a search and document index migration,
because library and editor performance now depend on scanning files.

## New proposals recorded

The registry gained entries for fuzzing and property tests (FI-053), performance
budgets without telemetry (FI-056), large-project virtualization (FI-047), and
Android quick capture (FI-049), among others. None are authorized for
implementation.
