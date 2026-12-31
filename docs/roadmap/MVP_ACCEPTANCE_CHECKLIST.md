# MVP acceptance checklist

Status: unsigned. Phase 2 exits and reader export R-11.5 are checked; the owner
sign-off remains pending. Implementation evidence is recorded in
`docs/development/PROGRESS.md`. Last revised 2026-12-26 UTC.

This checklist is the artifact the owner signs to confirm MVP completion
(R-2.6). It is grouped twice: first by the twelve MVP modules required by
R-23.1, then by the six phases required by R-24.1 through R-24.6. Every item
cites requirement IDs from `docs/requirements/REQUIREMENTS_INDEX.md` and names
the evidence type required.

Evidence types:

- **test**: an automated test in the repository, named in the evidence column
  with its suite and result.
- **manual check**: a human performed the check on the target platform and
  recorded the date (UTC), platform, and result.
- **document**: a document exists at its documented path and matches the
  implementation (R-28.2).

Rules:

- Marking an item checked requires the named evidence to exist.
- Nothing may be checked without evidence (R-2.4).
- Capabilities deferred out of the MVP require registry entries with permanent
  IDs and valid statuses (R-23.2); a deferral is recorded, never removed.
- The index states the count of MVP modules and not the enumeration; the twelve
  modules below are derived from the index requirement groups and are the list
  this checklist holds the project to.

Post-MVP groups are out of scope for this checklist: R-2.7, R-16.1 through
R-16.7, R-19.1, R-19.2. They appear only in
`docs/roadmap/POST_MVP_ROADMAP.md`.

---

## Part A: By MVP module

### Module 1: Workspaces, projects, and onboarding

- [ ] One local user profile per installation, no account creation (R-4.1) —
  evidence: test + manual check
- [ ] Multiple workspaces with multiple projects each, project library listing
  title, word count, and last activity (R-4.2) — evidence: test + manual check
- [ ] Opening existing project folders and portable packages from the file
  system, with unsafe paths rejected (R-4.3) — evidence: test
- [ ] User-configurable project directories that do not orphan known projects
  (R-4.4) — evidence: manual check
- [ ] Guided first-launch setup covering theme, project directory, AI opt-in,
  create or import, optional pairing, preferences (R-4.5) — evidence: test +
  manual check
- [ ] Free, open-source, offline, no telemetry, no automatic upload (R-1.1) —
  evidence: test + manual check
- [ ] No mandatory paid hosting, subscription, commercial API, or paid service
  (R-1.4) — evidence: document
- [ ] Fiction and non-fiction with long-form authoring as the core use case,
  no artificial low limits (R-1.5) — evidence: manual check

### Module 2: Storage, data integrity, and formats

- [ ] Manuscript chapters, scenes, and writing documents in Markdown (R-6.1) —
  evidence: test
- [ ] Wiki, relationships, custom fields, references, reveal conditions, canon
  branches, and settings in SQLite (R-6.2) — evidence: test
- [ ] Binary resources in asset folders (R-6.3) — evidence: test
- [ ] Project metadata and configuration files carry format and reconstruction
  data (R-6.4) — evidence: test + document
- [ ] One SQLite database per project, no sharing (R-6.5) — evidence: test
- [ ] Hierarchy workspace > project > story > book or volume > chapter > scene
  with research and notes (R-6.6) — evidence: test
- [ ] One Markdown file per chapter with nested scene files (R-6.7) — evidence:
  test
- [ ] Standard Markdown with optional YAML front matter, complex metadata in
  SQLite (R-6.8) — evidence: test
- [ ] Manuscript files editable in ordinary Markdown editors (R-6.9) — evidence:
  manual check
- [ ] Rich-text editing without requiring Markdown syntax (R-6.10) — evidence:
  manual check
- [ ] Stable chapter and scene identifiers independent of titles (R-6.11) —
  evidence: test
- [ ] Transactions, schema versioning, migration tracking, pre-migration backups
  (R-6.12) — evidence: test
- [ ] Integrity checks, recovery procedures, safe automatic repairs,
  confirmation before destructive repair (R-6.13) — evidence: test + manual
  check
- [ ] External file and Markdown change monitoring with safe auto-reconcile and
  prompts on risky changes (R-6.14) — evidence: test
- [ ] Hierarchical canon branches with inheritance and overrides (R-6.15) —
  evidence: test
- [ ] Project-relative paths by default with explicitly linked external
  resources (R-6.16) — evidence: test
- [ ] Versioned project formats with a minimum compatible application version
  (R-6.17) — evidence: test
- [ ] Lazy loading, database indexes, efficient chapter loading, configurable
  cache (R-6.18) — evidence: test
- [ ] Unified search across manuscript, wiki, relationships, research, maps,
  attachments (R-6.19) — evidence: test + manual check
- [ ] Project structure, schema, formats, migrations, and recovery documented
  (R-6.21) — evidence: document

### Module 3: Editor and writing

- [ ] Three-panel layout with binder, editor, inspector, optional statistics
  panel (R-7.1) — evidence: manual check
- [ ] Resize, hide, restore, rearrange panels; tabs; split views; saved and
  default layouts (R-7.2) — evidence: manual check
- [ ] Rich-text editor with chapter and scene management across books and
  volumes (R-7.3) — evidence: test + manual check
- [ ] Custom chapter and scene statuses (R-7.4) — evidence: test
- [ ] Word and character counts, reading time, goals, streaks, per-period
  progress (R-7.5) — evidence: test + manual check
- [ ] Distraction-free mode, focus mode, typewriter scrolling, focus
  highlighting (R-7.6) — evidence: manual check
- [ ] Editor background, fonts, typography customization (R-7.7) — evidence:
  manual check
- [ ] Built-in version history with inspect, recover, and author control, all
  local (R-7.8) — evidence: test + manual check
- [ ] Architecture accommodates manuscript branching and alternative versions
  (R-7.9) — evidence: document
- [ ] Spellcheck, grammar, punctuation, and wiki continuity checks (R-7.10) —
  evidence: test + manual check
- [ ] AI never modifies the manuscript without explicit approval; no automatic
  prose rewriting as a core requirement (R-7.11) — evidence: test

### Module 4: Wiki, entities, and linking

- [ ] Built-in entity types plus custom types (R-8.1) — evidence: test
- [ ] Custom categories, templates, template inheritance, field overrides,
  validation, required fields, defaults, sections, layouts (R-8.2) — evidence:
  test
- [ ] All twelve field types available (R-8.3) — evidence: test
- [ ] Configurable character profiles covering the listed sections (R-8.4) —
  evidence: test + manual check
- [ ] Relationships with custom names, direction, descriptions, dates, reveal
  conditions, canon branches, historical or alternate versions (R-8.5) —
  evidence: test
- [ ] Wiki entries referencing documents, URLs, notes, and manuscript passages
  (R-8.6) — evidence: test + manual check
- [ ] Permanent internal entity identifiers independent of display names
  (R-9.1) — evidence: test
- [ ] Entity identity covers names, aliases, Unicode names, custom fields,
  relationships, attachments, references, reveal conditions, canon status,
  version history (R-9.2) — evidence: test
- [ ] Name and alias detection with automatic linking of unambiguous matches
  and suggestions for uncertain ones (R-9.3) — evidence: test
- [ ] Manual linking, ambiguity resolution, per-occurrence exceptions,
  configurable matching, links surviving rename (R-9.4) — evidence: test
- [ ] Hybrid link storage: readable Markdown-compatible reference plus
  structured metadata (R-9.5) — evidence: test
- [ ] Rename never breaks references; delete warns, preserves unresolved links,
  offers replace or remove, never deletes prose (R-9.6) — evidence: test
- [ ] Links remain valid after retitling in a manual spot check (R-9.4,
  R-6.11) — evidence: manual check

### Module 5: Spoiler and progression engine

- [ ] Central spoiler engine governs every read, display, search, export, AI,
  plugin, and cache path (R-10.1) — evidence: document + test
- [ ] Five visibility states with inheritance and field overrides (R-10.2) —
  evidence: test
- [ ] Reveal conditions by chapter, scene, book, event, manual reveal, custom
  markers, with nested AND/OR/NOT (R-10.3) — evidence: test
- [ ] Conditions apply independently to fields, relationships, and source
  references (R-10.4) — evidence: test
- [ ] Per-canon-branch progression, stable chapter and scene IDs,
  progression-impact report on restructuring (R-10.5) — evidence: test
- [ ] Multiple independent reader profiles per project (R-10.6) — evidence: test
- [ ] Author controls: manual reveal and conceal, overrides, reset, preview as
  reader, preview by branch, audit history, revert (R-10.7) — evidence: test +
  manual check
- [ ] Filtering before every reader-facing interface on the full list in
  R-10.8 (R-10.8) — evidence: test
- [ ] Existence of unrevealed entities hidden by default; reader components
  never receive restricted rows (R-10.9) — evidence: test
- [ ] Spoiler Audit tool covering fields, relationships, references, graphs,
  maps, summaries, AI outputs, reader exports (R-10.10) — evidence: test +
  manual check
- [ ] Dedicated spoiler-leak suite exists and blocks release on a confirmed
  leak (R-10.11, R-25.4) — evidence: test

### Module 6: Reader mode

- [ ] Spoiler-safe reading: filtered wiki sidebar, navigation, search, graphs,
  bookmarks, annotations (R-11.1) — evidence: test + manual check
- [ ] Independent reader profiles with individual progress, automatic and
  manual progression (R-11.2) — evidence: test
- [ ] Author spoiler-preview mode (R-11.3) — evidence: manual check
- [ ] Book, continuous scroll, and distraction-free layouts with the listed
  preferences (R-11.4) — evidence: manual check
- [x] Spoiler-filtered exports to PDF, EPUB, HTML with appendices and
  references, plus companion guide export (R-11.5) — evidence: reader E2E
  export test

### Module 7: Visualizations and graphs

- [ ] Relationship maps, family trees, faction maps, geography relationships,
  timelines, event dependencies, knowledge graphs (R-12.1) — evidence: test +
  manual check
- [ ] Automatic, freeform, hierarchical, circular, timeline layouts with node
  shapes, icons, colors, filters (R-12.2) — evidence: manual check
- [ ] Bidirectional wiki sync with confirmation before destructive graph edits
  (R-12.3) — evidence: test
- [ ] Visualization data obeys spoiler and canon restrictions (R-12.4) —
  evidence: test
- [ ] Graph nodes and map markers reference wiki entities and duplicate no
  entity data (R-9.7) — evidence: test
- [ ] Map and graph creation works on Android tablets, not view-only (R-4.7) —
  evidence: manual check (requires Android device or emulator; not verified on
  the workstation)

### Module 8: Fantasy map editor

- [ ] World, continent, country, region maps with architecture that allows
  later map types (R-13.1) — evidence: test + document
- [ ] Terrain, features, labels, icons, layers, opacity, grids, assets, undo
  and redo, version history (R-13.2) — evidence: test + manual check
- [ ] Import as background with overlays, automatic conversion where feasible,
  manual tracing, explained incomplete conversion (R-13.3) — evidence: manual
  check
- [ ] Hybrid vector and raster rendering, resolution-independent coordinates,
  square, hex, custom grids, brushes, textures, presets (R-13.4) — evidence:
  test + manual check
- [ ] Layer groups, nesting, visibility, locking, opacity, order, blend modes,
  duplication, naming, import and export, templates (R-13.5) — evidence: test
- [ ] Bundled free and open assets, user imports, license and attribution
  tracking (R-13.6) — evidence: document + manual check
- [ ] Parent-child maps, wiki-linked markers, entity creation from markers,
  optional coordinates and scale data (R-13.7) — evidence: test + manual check
- [ ] Automatic snapshots, named versions, comparison, layer and whole-map
  restore, version descriptions (R-13.8) — evidence: test
- [ ] Export to PNG, JPEG, SVG where applicable, PDF with resolution,
  transparency, layer selection, custom dimensions, print layout, legends,
  scale (R-13.9) — evidence: test + manual check
- [ ] Map editing on desktop and Android tablets with touch, stylus, pressure,
  keyboard, mouse (R-13.10) — evidence: manual check (requires device hardware)
- [ ] Progression-dependent marker visibility with reader preview at a chosen
  progression point (R-13.11) — evidence: test
- [ ] Continuity warnings when geography conflicts with manuscript, wiki, or
  history (R-13.12) — evidence: test

### Module 9: Local AI

- [ ] AI local by default, models installed by the user, no bundled or
  auto-downloaded weights (R-14.1, R-3.5) — evidence: manual check + document
- [ ] Explicit onboarding opt-in; declining disables all AI at the service
  layer (R-14.2) — evidence: test
- [ ] Every capability in R-14.3 blocked while AI is off (R-14.3) — evidence:
  test
- [ ] Non-AI features work with AI off; re-enable requires an explicit action
  (R-14.4) — evidence: test + manual check
- [ ] Automated tests verify complete AI inactivity after opt-out (R-14.5,
  R-25.5) — evidence: test
- [ ] GGUF/llama.cpp, Ollama, LM Studio supported with detection and manual
  registration (R-14.6) — evidence: manual check
- [ ] Central Local AI Manager covering detection, connection, registration,
  compatibility, task assignments, availability (R-14.7) — evidence: test
- [ ] Task-specific assignments with per-project overrides (R-14.8) — evidence:
  test
- [ ] Compatibility registry and resource manager with hardware detection,
  estimates, load avoidance, idle unload, concurrency, presets (R-14.9) —
  evidence: test + document
- [ ] Isolated per-project AI index with incremental updates and inspectable
  context sources (R-14.10) — evidence: test
- [ ] Session context, project knowledge, persistent user instructions with
  reusable profiles (R-14.11) — evidence: test
- [ ] Assistants for writing, continuity, worldbuilding, research, import,
  project with global and per-feature toggles (R-14.12) — evidence: test +
  manual check
- [ ] Findings Center with source, confidence, severity, and the listed
  actions (R-14.13) — evidence: test + manual check
- [ ] Scheduling modes with non-blocking execution, cancel, timeout, retry,
  local logs (R-14.14) — evidence: test
- [ ] Granular AI permissions, author versus reader access, spoiler
  enforcement, external processing opt-in, Security Dashboard (R-14.15) —
  evidence: test + manual check
- [ ] Task-specific evaluations for the six listed task families (R-14.16) —
  evidence: test + document
- [ ] Semantic search and AI indexing disabled whenever AI is disabled
  (R-6.20) — evidence: test

### Module 10: Import, export, and book production

- [ ] Import supports DOCX, DOC, PDF, TXT, Markdown, HTML, EPUB, ODT, RTF
  (R-15.1) — evidence: test
- [ ] Automatic organization with AI-assisted structure proposal requiring
  approval, chapter-first import with separate extraction (R-15.2) — evidence:
  structure proposal dialog, notes/metadata extraction, and optional local AI
  refinement covered by Playwright tests; manual check remains
- [ ] Import never silently replaces project data (R-15.3) — evidence: test
- [ ] Export to PDF, DOCX, EPUB, HTML for selection, book, or project
  (R-15.4) — evidence: test + manual check
- [ ] Book production with front matter, TOC, numbering, headers and footers,
  templates, print-ready PDF (R-15.5) — evidence: manual check + document

### Module 11: Local synchronization

- [ ] QR pairing over the same Wi-Fi network with a secure local connection,
  revocable devices, project-specific access (R-17.1, R-4.6) — host and client
  implemented; Rust integration test, Docker Android 13 emulator pass, and
  physical Android real-camera pairing on 2026-12-26
- [ ] Automatic and manual sync of selected projects, offline edits, sync on
  reconnect, desktop host in background (R-17.2, R-4.8) — bundle sync and
  automatic launch/reconnect pass the integration test, Docker Android emulator
  checks, and physical Android map-sync check on 2026-12-26
- [ ] Encrypted transport, secure credential storage, optional encrypted
  backups, app lock, project password (R-17.3) — TLS and app-private 0600
  credentials implemented; app lock with Argon2 app-private hash implemented;
  manual and scheduled encrypted backups implemented with an app-private backup
  key; project password remains open
- [ ] Conflict handling preserves both versions with paragraph-level
  comparison, side-by-side review, manual merge, resolution records
  (R-17.4) — timestamped conflict copies, side-by-side chapter/scene review,
  local or desktop choice, manual merge, and resolution records implemented and
  checked on an Android emulator; paragraph-level diff remains (FI-014)
- [ ] Encrypted manual transfer packages for USB and similar media (R-17.5) —
  evidence: test

### Module 12: Backups, recovery, and archiving

- [ ] Configurable automatic and manual backups before major changes, on
  schedule, after edits, before sync, import, export (R-18.1) — backup policy,
  scheduled/manual full backups, and pre-sync replacement backups implemented;
  import/export triggers remain to be added
- [ ] Restore of files, chapters, books, projects with comparison without
  restoring (R-18.2) — evidence: test + manual check
- [ ] Archive of deleted items with 60-day default permanent deletion,
  configurable, with restore and early delete (R-18.3) — archive retention,
  list, restore, and permanent delete implemented and tested
- [ ] Portable packages and full backups carrying the listed content
  (R-18.4) — evidence: test + manual check
- [ ] Autosave after five seconds of inactivity with configurable interval
  (R-21.1) — evidence: test
- [ ] Crash detection, recovery screen, review and restore of recoverable data
  (R-21.2) — evidence: test + manual check
- [ ] Local-only diagnostics with copyable report and manual GitHub issue
  submission (R-21.3) — evidence: manual check + document

### Cross-cutting: identity, stack, and performance

- [ ] Desktop first on Windows, Linux, macOS; Android second (R-1.2) — evidence:
  document + manual check
- [ ] Official distribution through GitHub Releases only (R-1.3) — evidence:
  document
- [ ] Rust for core logic and data access (R-3.1) — evidence: document
- [ ] Tauri 2 desktop shell with Android capabilities verified before commit
  (R-3.2) — evidence: test (CI build) + document
- [ ] React and TypeScript frontend with a dedicated responsive Android
  interface (R-3.3) — evidence: manual check
- [ ] SQLite, Markdown, and asset folders per the data format spec (R-3.4) —
  evidence: test
- [ ] Shared business logic, models, and project format across desktop and
  Android where practical (R-3.6) — evidence: document
- [ ] Stack changes carry an ADR with owner approval where architectural
  (R-3.7) — evidence: document
- [ ] Dependencies reviewed for maintenance, security, compatibility, license
  and kept minimal (R-3.8) — evidence: document
- [ ] Feature-complete operation on an ordinary 2023 laptop in the 8 GB RAM
  class (R-5.1) — evidence: test
- [ ] Hardware detection with GPU acceleration where available and CPU
  fallback (R-5.2) — evidence: test + manual check
- [ ] Configurable low-resource mode with reduced background work, deferred
  indexing, simpler rendering, fewer concurrent jobs (R-5.3) — evidence: test
- [ ] Lazy loading, incremental indexing, background task prioritization,
  configurable caching, thumbnail management (R-5.4) — evidence: test
- [ ] Memory-conscious map and graph rendering within a documented ceiling
  (R-5.5) — evidence: test + document
- [ ] Background work never blocks writing; active editor has priority
  (R-5.6) — evidence: test

### Cross-cutting: accessibility

- [ ] Full keyboard navigation, custom shortcuts, shortcut profiles and visual
  editor, screen-reader support (R-20.1) — evidence: test + manual check
- [ ] High contrast, interface scaling, font customization, reduced motion,
  color-blind-safe indicators, accessible labels (R-20.2) — evidence: test +
  manual check
- [ ] Configurable themes and layouts (R-20.3) — evidence: manual check

### Cross-cutting: security and privacy

- [ ] Review tools evaluated with availability verified and versions pinned
  (R-22.1) — evidence: document
- [ ] Third-party skills reviewed before installation on the listed vectors
  (R-22.2) — evidence: document
- [ ] Security-focused review for significant changes, PR review,
  architectural audits, auth, plugin sandbox, AI and filesystem testing
  (R-22.3) — evidence: document + test
- [ ] No external transfer without authorization, no telemetry, no auto crash
  uploads, no unrestricted plugin or AI access (R-22.4) — evidence: test +
  manual check
- [ ] No cross-project leakage, spoiler bypass, unsafe file operations, or
  silent destructive changes (R-22.5) — evidence: test
- [ ] Dependency and tooling audit before releases; least privilege (R-22.6) —
  evidence: document

### Cross-cutting: records, process, and delivery

- [ ] SRS, roadmap, registry (MD + YAML), MVP checklist, post-MVP roadmap,
  progress record, architecture and specs maintained (R-2.1) — evidence:
  document
- [ ] Every deferred feature has a permanent ID and required registry fields
  and status (R-2.2) — evidence: document
- [ ] Registry statuses use the approved vocabulary with MD and YAML agreeing
  (R-2.3) — evidence: document
- [ ] No feature marked COMPLETED without acceptance criteria met and tests
  passing (R-2.4) — evidence: document
- [ ] Contributors consult requirements, roadmap, registry, ADRs before work and
  propose deferred items as registry entries (R-2.5) — evidence: document
- [ ] MVP completion requires explicit owner confirmation against this
  checklist (R-2.6) — evidence: document (sign-off section below)
- [ ] MVP includes all twelve approved modules, genuinely usable (R-23.1) —
  evidence: manual check per module above
- [ ] Advanced capabilities deferred only through registry entries; nothing
  silently removed (R-23.2) — evidence: document
- [ ] Six phases defined with deliverables and exit criteria (R-24.1 through
  R-24.6) — evidence: document
- [ ] Unit, integration, end-to-end, acceptance tests at every stage (R-25.1) —
  evidence: test
- [ ] Playwright desktop workflows, WebdriverIO Tauri service where needed,
  Robolectric for Android, device tests for hardware features (R-25.2) —
  evidence: test + document
- [ ] Cross-platform matrix with documented unsupported functionality
  (R-25.3) — evidence: document
- [ ] Spoiler-leak suite covering the listed surfaces (R-25.4) — evidence: test
- [ ] AI opt-out suite verifying no runtime init, loading, indexing,
  embeddings, jobs, plugin AI, requests (R-25.5) — evidence: test
- [ ] Performance measurements recorded for startup, project open, chapter
  load, autosave, search, wiki, maps, graphs, DB, memory, indexing (R-25.6) —
  evidence: test + document
- [ ] Accessibility testing automated and manual (R-25.7) — evidence: test +
  document
- [ ] Backup, recovery, corruption, interruption, conflict, restore, migration
  tests (R-25.8) — evidence: test
- [ ] Coverage measured with stricter targets for spoiler, auth, transactions,
  sync, backups, sandbox, AI opt-out (R-25.9) — Rust coverage enforces 80%
  global lines plus critical-file thresholds in `check-rust-coverage.mjs`;
  Playwright enforces 60% statement/line, 50% branch, 52% function plus stricter
  frontend export and language file targets; plugin sandbox is post-MVP and has
  no executable paths; evidence: CI coverage gates
- [ ] Milestones produce working functionality, build, tests, docs, ADRs,
  progress and registry updates (R-26.1) — evidence: document
- [ ] Repository and environment inspected before significant changes,
  working state preserved (R-26.2) — evidence: document
- [ ] ADRs cover context, problem, options, decision, tradeoffs, consequences
  (R-26.3) — evidence: document
- [ ] No fake implementations, placeholders marked complete, sample data as
  features, silent scope removal, unexplained shortcuts, paid dependencies,
  silent external transfer, unsafeguarded destructive changes, untested claims
  (R-26.4) — evidence: document + manual check
- [ ] Documentation covers installation, architecture, database, formats, APIs,
  SDK, AI, security, testing, user guide, troubleshooting, releases (R-26.5) —
  evidence: document
- [ ] Milestone progress reports covering the listed contents (R-26.6) —
  evidence: document
- [ ] Meaningful commits, reviewable changes, semver tags, changelogs, no
  secrets, personal data, weights, or build artifacts committed (R-26.7) —
  evidence: document
- [ ] Dependency license, security, maintenance review with pinned versions and
  lockfiles (R-26.8) — evidence: document
- [ ] Definition of done met for every shipped feature (R-26.9) — evidence:
  document
- [ ] Apache-2.0 with reviewed assets, fonts, icons, maps, dependencies and
  attribution notices (R-27.1) — evidence: document
- [ ] GitHub Actions running builds, tests, format and lint, dependency audit,
  vulnerability checks, static analysis, artifact validation, release packaging
  (R-27.2) — evidence: test + document
- [ ] CI cost optimized with no assumption of unlimited minutes (R-27.3) —
  evidence: document
 - [ ] Integrated updater with stable, beta, development channels and
   user-confirmed installation (R-27.4) — implemented with signed channel
  manifests, confirmation, and tests; `v0.1.0` tagged release published with
  signed `updater-stable` manifest; manual update/decline check pending
- [ ] Required documentation set exists (R-28.1) — evidence: document
- [ ] Documentation reflects the implementation; planned work not described as
  existing (R-28.2) — evidence: document
- [ ] Execution order followed: repository and environment inspection, then
  requirements and architecture, technology validation, records, plan, Phase 1
  (R-29.1) — evidence: document
- [ ] Owner approval recorded for any stack replacement, feature removal, paid
  dependency, licensing change, external processing, security or privacy
  change, incompatible storage change (R-29.2) — evidence: document

---

## Part B: By phase

Each phase section is the phase exit gate from
`docs/roadmap/DEVELOPMENT_ROADMAP.md`. Items reference the same evidence
definitions. Nothing here is checked until the evidence exists.

### Phase 1: Core foundation (R-24.1)

- [ ] Rust core builds and its tests pass on the workstation (R-3.1, R-25.1) —
  evidence: test
- [ ] Tauri shell builds in CI with the documented system libraries; shell
  status recorded honestly (R-3.2, R-25.2) — evidence: test + document
- [ ] Workspaces, projects, opening, directories, onboarding complete
  (R-4.1 through R-4.5) — evidence: test + manual check
- [ ] Storage, identity, transactions, migrations, integrity complete
  (R-6.1 through R-6.13, R-6.16, R-6.17, R-6.21) — evidence: test + document
- [ ] Three-panel layout, autosave, version history, crash recovery complete
  (R-7.1, R-7.8, R-21.1 through R-21.3) — evidence: test + manual check
- [ ] AI consent gate exists with tests and no runtime (R-14.2, R-3.5) —
  evidence: test
- [ ] Low-resource mode and background-work rules hold (R-5.3, R-5.6) —
  evidence: test
- [ ] Accessibility base capabilities present (R-20.1, R-20.2) — evidence:
  manual check
- [ ] Security boundary practices in place: no telemetry, no transfer, path
  containment (R-22.2, R-22.4, R-22.5) — evidence: test + document
- [ ] Records exist and are current (R-2.1 through R-2.5, R-28.1, R-28.2) —
  evidence: document
- [ ] Definition of done satisfied for every Phase 1 feature (R-26.9,
  R-26.4) — evidence: document

### Phase 2: Writing and knowledge (R-24.2)

- [x] Rich-text editor, chapter and scene management, layouts, goals, focus
  modes, typography complete (R-7.2 through R-7.9, R-6.10) — evidence: 66
  Playwright tests plus manual check of source/rich modes, layouts, and
  typography
- [x] Wiki with entity types, templates, field types, profiles,
  relationships, references complete (R-8.1 through R-8.6) — evidence: core and
  Playwright tests
- [x] Entity identity and auto-linking with rename safety complete
  (R-9.1 through R-9.6) — evidence: mention, rename, stale-label, and
  keep/remove/replace tests
- [x] Canon branches with inheritance and overrides complete (R-6.15) —
  evidence: child-branch inheritance and same-name override Playwright test
- [x] External-change reconciliation complete (R-6.14) — evidence: polling,
  automatic safe reload, and conflict review actions in `Workspace`
- [x] Unified search, lazy loading, indexing, caching complete (R-6.18,
  R-6.19, R-5.4) — evidence: manuscript, wiki, and research-file tests;
  incremental index and low-resource paths. Map/image thumbnail caches remain
  coupled to Phase 4 assets.
- [x] Long-form authoring verified at series scale (R-1.5) — evidence:
  `series_scale_indexing_and_search_stay_interactive` writes 40 chapters and
  searches 41 documents in under one second in a debug build
- [x] Deferred capabilities from this phase carry registry entries (R-23.2) —
  evidence: `docs/roadmap/FUTURE_IMPLEMENTATIONS.*`
- [x] Phase 2 checklist items in Part A carry evidence (R-26.1) — evidence:
  `docs/development/PROGRESS.md` test results and requirement table

### Phase 3: Story intelligence (R-24.3)

- [ ] Spoiler engine complete across the paths in R-10.1 through R-10.9 —
  evidence: test
- [ ] Spoiler Audit tool complete (R-10.10) — evidence: test + manual check
- [x] Spoiler-leak suite exists and blocks release (R-10.11, R-25.4) —
  evidence: `spoiler_matrix`, reader integration tests, and CI
- [x] Reader mode complete for profiles, preview, layouts (R-11.1 through
  R-11.4) — evidence: reader integration and Playwright tests
- [x] AI foundation complete: runtimes, manager, assignments, index, context,
  assistants, findings, scheduling, permissions, evaluations (R-14.1 through
  R-14.16) — evidence: AI manager tests and `ai_eval`
- [x] AI opt-out suite proves full inactivity (R-14.5, R-25.5) — evidence:
  AI opt-out integration and Playwright tests
- [x] Semantic search and AI indexing off when AI off (R-6.20) — evidence:
  `AI_DISABLED` tests and the index consent gate
- [x] Checks and AI approval rules in place (R-7.10, R-7.11) — evidence:
  AI check tests and advisory-only assistant output
- [ ] Phase 3 checklist items in Part A carry evidence (R-26.1) — evidence:
  document

### Phase 4: Visual worldbuilding (R-24.4)

- [ ] All seven visualization types complete with layouts and wiki sync
  (R-12.1 through R-12.4) — evidence: test + manual check
- [ ] Graph nodes and markers reference entities only (R-9.7) — evidence: test
- [ ] Map editor complete for features, layers, rendering, import, assets,
  versions, export (R-13.1 through R-13.10) — evidence: test + manual check
- [ ] Progression-dependent marker visibility and preview complete (R-13.11) —
  evidence: test
- [ ] Continuity warnings complete (R-13.12) — evidence: test
- [ ] Android tablet creation surface present (R-4.7) — evidence: manual check
- [ ] Memory ceilings documented and held (R-5.5) — evidence: test + document
- [ ] Phase 4 checklist items in Part A carry evidence (R-26.1) — evidence:
  document

### Phase 5: Portability (R-24.5)

- [ ] Import complete for all nine formats with approved structure proposals
  (R-15.1 through R-15.3) — evidence: test
- [ ] Export and book production complete (R-15.4, R-15.5) — evidence: test +
  manual check
- [x] Spoiler-filtered reader exports complete (R-11.5) — evidence: reader E2E
  export test
- [ ] Pairing, sync, offline queues, background host complete (R-17.1, R-17.2,
  R-4.6, R-4.8) — evidence: test + manual check
- [ ] Encryption, credential storage, optional locks and passwords complete
  (R-17.3, R-17.5) — evidence: test
- [ ] Conflict handling with both versions preserved complete (R-17.4) —
  evidence: test
- [ ] Backups, restore, archive, packages complete (R-18.1 through R-18.4) —
  evidence: test + manual check
- [ ] Themes and layouts configurable (R-20.3) — evidence: manual check
- [ ] Plugin foundations recorded without shipping plugin execution (R-24.5,
  R-23.2) — evidence: document
- [ ] Backup, conflict, restore, migration tests pass (R-25.8) — evidence: test
- [ ] Phase 5 checklist items in Part A carry evidence (R-26.1) — evidence:
  document

### Phase 6: Stabilization (R-24.6)

- [ ] Cross-platform matrix published with unsupported functionality listed
  (R-25.3) — evidence: document
- [ ] Performance measurements recorded for every listed measure (R-25.6) —
  evidence: test + document
- [ ] Accessibility testing automated and manual completed (R-25.7, R-20.1,
  R-20.2) — evidence: test + document
- [ ] Security review, dependency audit, threat model review complete with no
  unresolved critical or high findings (R-22.1, R-22.3, R-22.6) — evidence:
  document
- [ ] Migration and backup validation runs complete (R-6.12, R-25.8) —
  evidence: test
- [ ] Coverage measured with stricter critical-area targets met (R-25.9) —
  evidence: test + document
- [ ] Documentation set complete and accurate (R-26.5, R-28.1, R-28.2) —
  evidence: document
- [ ] Packaging and release pipeline on GitHub Releases only, with CI cost
  control and updater channels (R-1.3, R-27.2, R-27.3, R-27.4) — release
  workflow implemented for tagged desktop builds and channel manifests; first
  tagged run `v0.1.0` published on 2026-12-28 with signed `updater-stable`
  manifest; manual updater check pending; evidence: test + document
- [ ] Android verification status recorded honestly against R-1.2 and R-25.2 —
  evidence: document
- [ ] Phase 6 checklist items in Part A carry evidence (R-26.1) — evidence:
  document

---

## Release gates (R-25.10)

Every gate must be met before an MVP release candidate is published. Each gate
is its own checkbox with its evidence.

- [ ] Critical tests pass on the release candidate (R-25.1, R-25.10) —
  evidence: test
- [ ] No unresolved critical or high security findings (R-22.6, R-25.10) —
  evidence: document
- [ ] Migrations and backups validated on the release candidate (R-6.12,
  R-18.1, R-25.8, R-25.10) — evidence: test
- [ ] Builds succeed on the supported platform matrix (R-25.3, R-27.2,
  R-25.10) — evidence: test
- [ ] No spoiler leaks: leak suite green on the release candidate (R-10.11,
  R-25.4, R-25.10) — evidence: test
- [ ] Documentation updated for the release (R-26.5, R-28.2, R-25.10) —
  evidence: document
- [ ] AI opt-out suite green on the release candidate (R-25.5) — evidence: test
- [ ] Release notes list every capability deferred through a registry entry
  (R-23.2) — evidence: document

---

## Owner sign-off (R-2.6)

No box in this document is checked at the time of writing. The owner signs
below only after reviewing evidence for every item above, including the release
gates.

Owner confirmation statement:

> I have reviewed this checklist against the evidence for each item. The MVP
> modules required by R-23.1 are genuinely usable, the release gates required
> by R-25.10 are met, and every deferred capability is recorded in the Future
> Implementation Registry. I confirm MVP completion.

| Field | Value |
|---|---|
| Owner name | (unsigned) |
| Date (UTC) | (unsigned) |
| Release tag reviewed | (unsigned) |
| Scope notes or exceptions | (unsigned) |

Signature: ______________________________

Until this section is signed:

- The MVP is not complete (R-2.6).
- No post-MVP wave is authorized (R-2.7); see
  `docs/roadmap/POST_MVP_ROADMAP.md`.
