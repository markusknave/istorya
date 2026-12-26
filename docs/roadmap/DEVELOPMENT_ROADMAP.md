# Development roadmap

Status: Phase 1 core, interface, CI, and Android packaging are implemented; Phase
2 is implemented and tested; Phase 3 is implemented for current reader/AI
surfaces with audit/check completion open; Phase 4 graph and map surfaces are
implemented with advanced map tooling open; Phase 5 sync, backups, archive,
portable packages, and imports/exports are implemented with encryption and
advanced production open; Phase 6 CI and initial validation tests exist. Last
revised 2026-12-26 UTC.

This document expands R-24.1 through R-24.6 into six phases with deliverables,
module dependencies, parallel-safe work units, and exit criteria. Requirement
IDs are cited from `docs/requirements/REQUIREMENTS_INDEX.md`. Phase 2 is
implemented and tested; Phase 1 implementation and CI are in place with
remaining exit evidence open; Phases 3, 4, and 5 are partially implemented; and
Phase 6 baseline validation exists. The status table and
`docs/development/PROGRESS.md` are the current source of what is built.

Related records: `docs/requirements/SOFTWARE_REQUIREMENTS_SPECIFICATION.md`,
`docs/roadmap/MVP_ACCEPTANCE_CHECKLIST.md`,
`docs/roadmap/POST_MVP_ROADMAP.md`, the Future Implementation Registry, and the
progress record.

## Rules for this roadmap

- A phase ends only when its exit criteria are met and the MVP checklist items
  for that phase carry evidence (R-26.1, R-26.9).
- Scope may move only through registry entries with permanent IDs (R-23.2).
- Status changes are recorded in the progress record; this document states
  phase definitions, and the progress record states where work stands.
- Post-MVP work requires owner approval (R-2.7) and the gate described at the
  end of this document.

## Phase status summary

| Phase | Title | Index ID | Status |
|---|---|---|---|
| 1 | Core foundation | R-24.1 | Implementation complete; exit checklist open |
| 2 | Writing and knowledge | R-24.2 | Implemented and tested |
| 3 | Story intelligence | R-24.3 | In progress |
| 4 | Visual worldbuilding | R-24.4 | In progress |
| 5 | Portability | R-24.5 | In progress |
| 6 | Stabilization | R-24.6 | In progress |

---

## Phase 1: Core foundation (R-24.1)

Scope from the index: Rust/Tauri structure, shared models, SQLite, Markdown,
workspaces, projects, autosave, onboarding, AI opt-in foundation, settings,
integrity.

### Requirements mapped to this phase

- Identity and constraints: R-1.1, R-1.2 (shared with 5), R-1.4
- Records and process: R-2.1 through R-2.5
- Stack: R-3.1 through R-3.8
- Platform and onboarding: R-4.1 through R-4.5
- Performance: R-5.1, R-5.2 (shared with 3), R-5.3, R-5.6
- Storage: R-6.1 through R-6.9, R-6.11, R-6.12, R-6.13, R-6.16, R-6.17, R-6.21
- Editor: R-7.1, R-7.8
- Accessibility: R-20.1 (shared with 6), R-20.2 (shared with 6), R-20.3 (shared
  with 5)
- Autosave and recovery: R-21.1, R-21.2, R-21.3
- Security: R-22.1 (shared with 6), R-22.2, R-22.3 (shared with 6), R-22.4,
  R-22.5
- Scope and roadmap: R-23.1 (all phases), R-23.2, R-24.1
- Testing: R-25.1, R-25.2 (shared with 5)
- Delivery: R-26.1 through R-26.9
- Licensing and CI: R-27.1, R-27.2 (shared with 6)
- Documentation: R-28.1 (all phases), R-28.2
- Execution: R-29.1, R-29.2

### Deliverables

1. Rust core crate with models, project manifest handling, path containment,
   manuscript read and atomic write, version snapshots, integrity report.
2. SQLite layer: schema v1, migrations with pre-migration backup, WAL
   configuration, seeded canon and reader-profile rows.
3. Tauri 2 shell with typed command handlers and stable error codes; CI job
   that builds it with the documented system libraries.
4. React and TypeScript frontend: onboarding wizard, project library,
   workspace with three-panel layout, Markdown writing surface, settings.
5. Autosave after five seconds of inactivity, crash recovery screen,
   local-only diagnostics.
6. AI consent gate (`Unset`, `Enabled`, `Disabled`) with tests; no AI runtime in
   this phase.
7. Low-resource mode and hardware detection groundwork (R-5.3, R-5.2).
8. Project records: SRS, architecture, data format spec, roadmap, this
   document, MVP checklist, registry in Markdown and YAML, progress record.
9. Playwright end-to-end coverage for first run, project creation, editing,
   autosave, and recovery.

### Module dependencies inside the phase

- Storage (R-6.x) blocks every other module: the manifest, front matter, and
  schema are the contract the UI and shell consume.
- Onboarding and settings (R-4.5, R-20.3) depend on the storage layer for
  persistence but can be built against its API in parallel.
- Autosave and recovery (R-21.x) depend on manuscript write paths (R-6.1,
  R-6.12).
- Integrity and migration (R-6.12, R-6.13) depend on the schema and must land
  before any later migration work.

### Parallel-safe work units

These can proceed concurrently without conflicting files once the storage
contracts exist:

- Records and documentation (R-2.1, R-26.5, R-28.1) alongside code work.
- CI workflow setup (R-27.2) alongside core crate work.
- Frontend theming, tokens, accessibility basics (R-20.1, R-20.2) alongside
  Rust storage work, given the typed IPC boundary.
- Review tooling evaluation (R-22.1, R-22.2) alongside feature work.
- Playwright test scaffolding alongside the shell command layer.

Serial items: schema definition, then migrations; manifest format, then every
consumer of it.

### Exit criteria

- `crates/istorya-core` builds and its tests pass on this workstation.
- `src-tauri` builds locally and CI checks the desktop shell on Linux, Windows,
  and macOS. Android builds universal and per-ABI debug/test-release APKs. Sync
  host and client flows have Rust integration tests, Docker Android emulator
  checks, and physical Android real-camera pairing and map-sync checks recorded
  on 2026-12-26.
- All Phase 1 requirement IDs in the checklist have evidence attached.
- No placeholder UI claims a later phase feature exists (R-26.4, R-28.2).
- Records listed in R-2.1 exist and are current; registry statuses are valid.
- A progress report covers addressed requirements, tests, security, limits, and
  remaining work (R-26.6).

---

## Phase 2: Writing and knowledge (R-24.2)

Implemented and tested as of 2026-12-26: schema version 17; incremental manuscript
index; wiki full-text index; unified manuscript, wiki, research, and attachment
search; entity types and inherited templates with child overrides; field
definitions, required and length/range validation, profiles, aliases, entity CRUD
and safe deletion, relationships with dates/reveal conditions/canon branches,
references, mention detection with accepted and suggested matches, manual
Markdown entity links with stale-label refresh, rich and source editing, focus
mode, persisted and mirrored panels, named/default layouts, custom document
statuses, daily/weekly/monthly/streak statistics with goals, editor typography,
canon branch inheritance, external-change reload/review, and a series-scale test.
Field history is not exposed; map and image thumbnail caches wait for the visual
phase.

Scope from the index: editor, chapters/scenes, wiki, fields/templates,
relationships, linking, canon, versions, search.

### Requirements mapped to this phase

- Product: R-1.5
- Performance: R-5.4
- Storage: R-6.10, R-6.14, R-6.15, R-6.18, R-6.19
- Editor: R-7.2 through R-7.7, R-7.9
- Wiki: R-8.1 through R-8.6
- Entities and linking: R-9.1 through R-9.6 (R-9.7 belongs to phase 4)
- Roadmap: R-24.2

### Deliverables

1. Rich-text editing surface with chapter and scene management, multiple books
   and volumes, customizable statuses.
2. Layout system: resizable panels, tabs, split views, saved and default
   layouts.
3. Writing statistics: counts, reading time, goals, streaks, per-period
   progress.
4. Focus features: distraction-free mode, focus mode, typewriter scrolling.
5. Wiki module: entity types, templates with inheritance, field types,
   character profiles, relationships, references to passages.
6. Entity identity and auto-linking with ambiguity handling and rename safety.
7. Canon branch hierarchy with inheritance and overrides.
8. External-change monitoring and reconciliation for Markdown files.
9. Unified search across manuscript, wiki, relationships, research, and
   attachments; lazy loading and indexing (R-5.4, R-6.18).
10. Version history controls for the author (extending R-7.8).

### Module dependencies inside the phase

- Wiki (R-8.x) depends on storage schema extensions and the Phase 1 schema
  versioning rules.
- Linking (R-9.x) depends on the wiki entity model and on reading manuscript
  files; auto-linking must run in background tasks that respect R-5.6.
- Canon branches (R-6.15) are a prerequisite for Phase 3 progression
  (R-10.5); they must exist before any spoiler work starts.
- Search (R-6.19) depends on the wiki and manuscript indexing; it must be
  structured so the spoiler engine can filter results later (R-10.8).
- Layout and statistics depend only on the Phase 1 shell and can proceed in
  parallel with wiki work.

### Parallel-safe work units

- Editor layout and focus features (R-7.2, R-7.6, R-7.7) beside wiki schema
  work.
- Statistics and goals (R-7.5) beside search work.
- External-change reconciliation (R-6.14) beside rich-text editing, as long as
  both touch the document save path in sequence.
- Search UI beside canon branch modeling.

Serial items: auto-linking and rename propagation, then research and attachment
indexing, then rich-text editing.

### Exit criteria

- All Phase 2 checklist items carry test, manual, or document evidence.
- Rename and delete flows pass their acceptance criteria without prose loss
  (R-9.6).
- Search returns results from every listed source on a fixture project
  (R-6.19).
- Documented performance budgets hold on the target hardware (R-5.1, R-5.4).
- Registry entries exist for every capability deferred out of this phase
  (R-23.2).

---

## Phase 3: Story intelligence (R-24.3)

Progress as of 2026-11-29: the spoiler/reader stack is implemented and tested.
Independent reader profiles, per-profile progression, reveal/reset controls,
nested reveal conditions, manual overrides with audit history, reader-safe
search, bookmarks, annotations, layouts, and a central reader view filter hidden
entities, fields, relationships, and link IDs. The local AI manager handles
consent, loopback runtime detection, model registration, task assignments,
findings, schedule settings, a project AI index, persistent context profiles,
reader-safe assistant execution, and continuity/language checks. Remaining:
plugin/cache filtering, the full surface leak matrix, granular permissions,
formal evaluations, and Tauri-shell verification. Reader-safe export,
autocomplete, queued background checks, and automatic schedule triggers are
implemented.

Scope from the index: progression, visibility, reveal conditions, profiles,
spoiler-safe search, Reader Mode, audit, AI foundation, findings.

### Requirements mapped to this phase

- Stack and performance: R-3.5, R-5.2 (shared with 1)
- Storage: R-6.20
- Editor: R-7.10, R-7.11
- Spoiler engine: R-10.1 through R-10.11
- Reader mode: R-11.1 through R-11.4 (R-11.5 belongs to phase 5)
- Local AI: R-14.1 through R-14.16
- Roadmap and testing: R-24.3, R-25.4, R-25.5

### Deliverables

1. Spoiler engine with visibility states, nested reveal conditions,
   per-branch progression, reader profiles, author controls, and audit tool.
2. Repository-level filtering: every query accepts a viewer and returns only
   permitted rows.
3. Reader mode with filtered sidebar, navigation, search, graphs, bookmarks,
   annotations, profiles, preview modes, and layouts.
4. Spoiler-leak test suite wired as a blocking check (R-10.11, R-25.4).
5. AI foundation: consent gate integration, local runtimes, Local AI Manager,
   compatibility registry, task assignments, isolated per-project index.
6. Assistants, Findings Center, scheduling with cancel and timeouts, permissions
   and Security Dashboard, evaluation fixtures (R-14.16).
7. Spellcheck, grammar, punctuation, and continuity checks (R-7.10).
8. AI opt-out test suite (R-25.5).

### Module dependencies inside the phase

- Spoiler engine first: reader mode, search filtering, AI context filtering,
  and later map and graph visibility all consume it.
- Canon branches from Phase 2 are required input (R-10.5).
- AI (R-14.x) depends on the Phase 1 consent gate and must never run before
  consent is `Enabled`.
- Findings Center depends on checks and AI tasks; it can start once the
  findings data model exists.
- Semantic search (R-6.20) depends on both the spoiler filter and AI being
  available; it must stay off when AI is off.

### Parallel-safe work units

- Reader layouts and typography preferences beside AI runtime detection work.
- Spellcheck and grammar tooling beside the Findings Center UI.
- Evaluation fixture preparation (R-14.16) beside engine implementation.
- Leak-suite harness construction can start as soon as the spoiler decision API
  exists, ahead of full UI coverage.

Serial items: spoiler decision API, then repository filtering, then every
reader-facing surface, then leak-suite coverage per surface.

### Exit criteria

- The leak suite covers every surface listed in R-25.4 and blocks on failure.
- The AI opt-out suite proves zero runtime init, loading, indexing, embeddings,
  jobs, plugin AI, and requests after opt-out (R-25.5).
- Spoiler Audit reports across fields, relationships, references, graphs, maps,
  summaries, AI outputs, and exports (R-10.10).
- Reader mode passes its acceptance criteria for profiles and preview
  (R-11.1 through R-11.4).
- All Phase 3 checklist items carry evidence.

---

## Phase 4: Visual worldbuilding (R-24.4)

Scope from the index: relationship maps, family trees, faction maps, timelines,
graphs, map editor, hierarchical maps, markers.

### Requirements mapped to this phase

- Platform and performance: R-4.7, R-5.5
- Entities: R-9.7
- Visualizations: R-12.1 through R-12.4
- Map editor: R-13.1 through R-13.12
- Roadmap: R-24.4

### Deliverables

1. Graph family: relationship maps, family trees, faction maps, geography
   relationships, timelines, event dependencies, knowledge graphs, with the
   layout and styling options in R-12.2.
2. Bidirectional wiki sync for graph edits with destructive-edit confirmation.
3. Map editor: terrain and feature tooling, layer system, hybrid
   vector/raster rendering, grids, brushes, undo/redo, snapshots and named
   versions.
4. Import as background with tracing, bundled open assets with attribution
   tracking.
5. Parent-child maps, wiki-linked markers, entity creation from markers,
   optional coordinates and scale.
6. Map export to PNG, JPEG, SVG where applicable, and PDF.
7. Progression-dependent marker visibility and reader preview (R-13.11).
8. Continuity warnings between geography and manuscript or wiki (R-13.12).
9. Tablet map and graph creation surface for Android (R-4.7), staged with the
   Android build.
10. Memory-conscious rendering with documented ceilings (R-5.5).

### Module dependencies inside the phase

- Graphs depend on the Phase 2 wiki entity model and the Phase 3 spoiler
  engine (R-12.4).
- Map markers depend on wiki entities (R-9.7) and on progression data
  (R-10.5, R-10.11).
- Map storage depends on a schema migration for `maps`, `map_layers`, and
  `map_markers`, which must land before editor work consumes them.
- Continuity warnings (R-13.12) may depend on AI availability but must degrade
  to non-AI checks when AI is off (R-14.4).
- Android tablet surface depends on the shared core and is verified only where
  Android toolchains exist.

### Parallel-safe work units

- Graph layouts and interaction beside map editor tooling, since they touch
  different modules and schema tables.
- Export pipelines for graphs and maps can proceed independently once each
  model exists.
- Asset and attribution tracking beside rendering work.
- Continuity warning rules beside rendering work.

Serial items: schema migration, then storage layer, then editor, then
progression-aware visibility.

### Exit criteria

- Each visualization type renders from fixture data and passes R-12 acceptance
  criteria.
- Map editing, versioning, and export pass their acceptance criteria
  (R-13.1 through R-13.10).
- Marker visibility obeys progression in author preview and exports
  (R-13.11).
- Documented memory ceilings hold on the target hardware (R-5.5).
- All Phase 4 checklist items carry evidence.

---

## Phase 5: Portability (R-24.5)

Scope from the index: import/export, book production, sync, conflicts,
backup/restore, archive, themes, plugin foundations.

### Requirements mapped to this phase

- Identity and platform: R-1.2 (shared with 1), R-4.6, R-4.8
- Reader: R-11.5
- Import and export: R-15.1 through R-15.5
- Synchronization: R-17.1 through R-17.5
- Backups and archiving: R-18.1 through R-18.4
- Accessibility: R-20.3 (shared with 1)
- Roadmap and testing: R-24.5, R-25.2 (shared with 1), R-25.8 (shared with 6)

### Deliverables

1. Import pipeline for DOCX, DOC, PDF, TXT, Markdown, HTML, EPUB, ODT, RTF
   with approval-gated structure proposals.
2. Export to PDF, DOCX, EPUB, HTML for selection, book, or project, all
   spoiler-filtered; book production with front matter, TOC, headers and
   footers, templates, print-ready PDF.
3. QR pairing, authenticated local sync host running in background, selected
   project sharing, reconnect sync — implemented at project-bundle level.
4. Conflict handling with dual preservation and a conflict review screen —
   implemented as a timestamped, marked conflict project with side-by-side
   document text, local or desktop choice, manual merge, and resolution records.
   Paragraph-level diffing remains deferred (FI-014).
5. Backup scheduling and manual backups, selective restore with comparison,
   archive with 60-day configurable deletion, portable and full backup
   packages.
6. Theme and layout configuration completing R-20.3.
7. Plugin foundations: permission model design, plugin data reservations in the
   schema, and the security review inputs required before the post-MVP plugin
   wave (R-24.5 plugin foundations; R-16.x stays post-MVP).
8. Android pairing and sync surface (R-4.6) — implemented; physical-device
   verification remains.

### Module dependencies inside the phase

- Backup (R-18.1) must exist before sync, import, and export trigger their own
  pre-change backups.
- Sync depends on the Phase 1 document identity model and the Phase 2
  external-change reconciliation (R-6.14).
- Conflict UI depends on sync change exchange; it cannot start before the
  change format exists.
- Export depends on the spoiler engine (R-11.5) and on book production
  templates.
- Plugin foundations depend on the security review practices from Phase 1
  (R-22.1 through R-22.3) and must not expose raw data access.

### Parallel-safe work units

- Import readers per format, split across work units against one import
  contract.
- Backup and archive beside sync transport work.
- Book production templates beside conflict UI.
- Theme completion beside any UI work.

Serial items: backup triggers, then sync transport, then conflict UI, then
release-grade device testing.

### Exit criteria

- Each import format has a fixture test; no import overwrites data silently
  (R-15.3).
- Exports validate for each target format (R-15.4, R-11.5).
- Conflict scenarios pass automated tests with both versions preserved
  (R-17.4).
- Backup, restore, archive, and migration tests pass (R-25.8).
- Sync and pairing security checks pass (R-17.1, R-17.3).
- All Phase 5 checklist items carry evidence.

---

## Phase 6: Stabilization (R-24.6)

Scope from the index: cross-platform tests, performance, accessibility,
security, migrations, backups, docs, packaging, CI, releases.

### Requirements mapped to this phase

- Identity and distribution: R-1.3
- Process: R-2.6
- Platform: R-4.6 and R-4.8 receive their verification evidence here where it
  was not obtained earlier
- Security: R-22.1 (shared), R-22.3 (shared), R-22.6, plus R-27.2 (shared
  with 1)
- Accessibility: R-20.1 (shared), R-20.2 (shared)
- Roadmap and testing: R-24.6, R-25.3, R-25.6, R-25.7, R-25.8 (shared with 5),
  R-25.9, R-25.10
- Licensing and distribution: R-27.2 (shared), R-27.3, R-27.4
- Documentation: R-28.1 (all phases), R-28.2

### Deliverables

1. Cross-platform test matrix with documented unsupported functionality per
   platform (R-25.3).
2. Performance measurement suite for every item in R-25.6 with recorded
   budgets.
3. Accessibility verification combining automated checks and manual passes
   (R-25.7).
4. Security review completion: dependency and tooling audit, threat model
   review, sandbox and AI testing, resolution of critical and high findings
   (R-22.6, R-25.10).
5. Migration and backup validation runs on release candidates (R-6.12,
   R-25.8).
6. Complete documentation set (R-26.5, R-28.1) with accuracy review
   (R-28.2).
7. Packaging and release pipeline on GitHub Releases only (R-1.3, R-27.2) with
   CI cost control (R-27.3).
8. Integrated updater with stable, beta, and development channels and
   user-confirmed installation (R-27.4).
9. Coverage measurement with stricter targets for spoiler, auth, transactions,
   sync, backups, sandbox, and AI opt-out (R-25.9).
10. Release checklist execution against R-25.10 gates.

### Module dependencies inside the phase

- Most of this phase validates the output of phases 1 through 5; each validation
  item depends on its feature existing with tests.
- Release gates (R-25.10) depend on the leak suite, the AI opt-out suite, the
  migration runs, and the security audit all being green.
- Updater and packaging depend on the release pipeline.
- Documentation review depends on all other items being final.

### Parallel-safe work units

- Performance instrumentation beside accessibility audit.
- Documentation drafting beside test stabilization, with a final accuracy
  pass.
- CI cost tuning beside matrix expansion.
- Security audit tracks run against independent subsystems.

Serial items: release candidate build, then migration and backup validation,
then gate review, then tag and publish.

### Exit criteria

- Every R-25.10 release gate is met: critical tests pass; no unresolved
  critical or high security findings; migrations and backups validated; builds
  succeed on the supported matrix; no spoiler leaks; documentation updated.
- The cross-platform matrix is published with unsupported functionality listed.
- The coverage report shows stricter targets met for the listed critical areas
  (R-25.9).
- MVP checklist has evidence for every item across all twelve modules and all
  six phases.
- Distribution runs through GitHub Releases only (R-1.3).

---

## Cross-phase dependencies

A compact view of what blocks what:

| Provider | Consumer | Requirement link |
|---|---|---|
| Phase 1 storage and identity (R-6.x) | every later phase | schema versioning, stable IDs |
| Phase 1 AI consent gate (R-14.2) | Phase 3 AI, Phase 4 continuity, Phase 5 import proposals | ai_disabled enforcement |
| Phase 2 canon branches (R-6.15) | Phase 3 progression (R-10.5) | branch inheritance |
| Phase 2 search structure (R-6.19) | Phase 3 spoiler-safe search (R-10.8) | filter-before-return rule |
| Phase 2 wiki identity (R-9.1) | Phase 4 graphs and markers (R-9.7, R-12.3) | reference by ID |
| Phase 3 spoiler engine (R-10.1) | Reader, graphs, maps, exports, AI context, plugins | single decision point |
| Phase 5 backup triggers (R-18.1) | sync, import, export | pre-change safety |
| Phase 5 sync conflict model (R-17.4) | post-MVP collaboration | preserved dual versions |
| Phase 6 release gates (R-25.10) | any published MVP artifact | gate review |

## Parallel-safe work units across phases

These are safe to run concurrently because they touch different modules and
share only stable contracts:

- Documentation and records work in any phase (R-2.1, R-26.5).
- CI and packaging work in phases 1 and 6 (R-27.2, R-27.3).
- Accessibility and theming work beside feature work in phases 1, 2, and 6
  (R-20.x).
- Test harness construction (unit, Playwright, leak suite, opt-out suite)
  beside feature implementation in every phase (R-25.1, R-25.4, R-25.5).
- Performance instrumentation beside feature work in phases 4, 5, and 6
  (R-25.6).
- Per-format import readers and per-export-target writers in phase 5.

Items that must stay serial: schema migrations; manifest format changes;
document write paths; the spoiler decision API; the sync change format; any
release gate review.

## Owner approval gate before post-MVP

Two requirements govern the transition:

1. **R-2.6** MVP completion requires explicit owner confirmation against
   `docs/roadmap/MVP_ACCEPTANCE_CHECKLIST.md`. Until the owner signs the
   checklist, the MVP is not complete regardless of implementation state.
2. **R-2.7** Post-MVP work starts only after the owner authorizes the specific
   features or waves. The proposed wave order is in
   `docs/roadmap/POST_MVP_ROADMAP.md`.

Additionally, R-29.2 requires owner approval for stack replacement, feature
removal, paid dependencies, licensing change, external processing,
security or privacy change, and incompatible storage change. Any phase-6 exit
item that would trigger one of those categories stops until approval is
recorded with date and scope.

The gate sequence at the end of the MVP:

- Phase 6 exit criteria met, with evidence recorded.
- Release gates from R-25.10 met for the release candidate.
- Owner reviews and signs the MVP acceptance checklist (R-2.6).
- Owner authorizes the first post-MVP wave, or the project holds at MVP
  maintenance (R-2.7).

No phase 2 through 6 work is claimed complete in this document, and no post-MVP
wave is authorized by this document.
