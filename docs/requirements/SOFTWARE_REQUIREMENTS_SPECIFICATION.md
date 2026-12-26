# Software requirements specification

Status: living specification, Phase 1 in progress. Last revised 2026-11-29 UTC.

This document expands every requirement group in
`docs/requirements/REQUIREMENTS_INDEX.md` into testable statements. Requirement
IDs are preserved verbatim. Changing a requirement means changing the index,
this specification, and any registry entry that cites it. Section numbers match
the index sections 1 through 29.

Conventions used throughout:

- MUST marks a testable obligation of the product. SHOULD marks an option whose
  absence must be documented. MAY marks permitted behavior.
- "The application" means the Istorya product built from this repository.
- Phase numbers in headings follow the index `Phase` column. Statements describe
  approved scope; they do not claim implementation status. Current status lives
  in the progress record.
- `AC-x.y` lines are acceptance criteria: checks a reviewer can run, inspect, or
  read in a document.

## Environment and build limits

These limits come from `docs/architecture/ARCHITECTURE.md` and apply to
verification claims in this specification.

The workstation that produced the foundation has no root access, no system C
compiler, and no WebKitGTK development libraries. Rust 1.100.1 and Zig 0.14.1
were installed under the user account; Zig supplies the C compiler and linker
that Rust and the bundled SQLite build need. JDK 17, Android SDK 37, and NDK
27.3 were installed under a scratch directory for packaging. As a result:

- `crates/istorya-core` builds and its tests run on this workstation.
- `src-tauri` is authored to the Tauri 2 interface but cannot link here. CI
  installs `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libsoup-3.0-dev`, and the
  Rust toolchain, then builds the shell.
- Android builds with JDK 17, SDK 37, and NDK 27.3. Universal debug and release
  APKs are produced; the Android 35 emulator passed the interface checks before
  KVM access was lost. No physical device has run the APK.

Consequently, any requirement that depends on the desktop Tauri shell or on
desktop packaging is verified in CI or on a release machine. Android packaging
is verified up to an installable APK; device pairing and the conflict review
surface remain open.

## Stack statement

The stack is fixed by R-3.1 through R-3.8 and by the architecture document:

- Rust for core application logic and data access (`crates/istorya-core`).
- Tauri 2 application shell for desktop (`src-tauri`); Android capabilities are
  verified before commitment (R-3.2).
- React 19 and TypeScript frontend built with Vite; a dedicated responsive
  Android interface; no CSS framework, Renewly-based tokens in
  `src/styles/tokens.css`.
- SQLite for structured data, one database per project, WAL mode; Markdown for
  manuscripts; asset folders for binaries.
- Local AI runtimes: llama.cpp/GGUF, Ollama, LM Studio, with no bundled weights.
- Playwright for desktop end-to-end tests; Robolectric and device tests for
  Android (R-25.2).

---

## 1. Product identity and constraints

Phase: 1, with distribution and platform items extending into phases 5 and 6.

### Purpose

This group fixes what the product is: license, offline character, platform
priority, distribution channel, cost model, and the writing domains it serves.
Every later requirement is interpreted inside these boundaries.

### Functional requirements

**R-1.1** The application MUST be free and open source under Apache-2.0, MUST
run fully offline, MUST collect no telemetry, and MUST perform no automatic
data upload. No feature may depend on a network request that the user did not
initiate.

**R-1.2** The application MUST support Windows, Linux, and macOS as the primary
platforms, and MUST support Android phones and tablets as the secondary
platform. Desktop support precedes Android; Android verification happens in the
phases named in the index (1 and 5).

**R-1.3** Official builds MUST be distributed through GitHub Releases only.
Other channels MAY mirror links but MUST NOT present themselves as official.

**R-1.4** The application MUST NOT require paid hosting, a subscription, a
commercial API, or any paid service. Every MVP capability MUST work without
credentials for a third-party service.

**R-1.5** The application MUST serve fiction and non-fiction across genres, and
MUST treat long-form authoring (novels, series, multi-volume works) as the core
use case. Limits such as chapter counts or word counts MUST NOT be artificially
low.

### Constraints

- Offline operation constrains licensing and distribution: no runtime license
  check, no account system.
- Platform parity is bounded by R-3.6: shared business logic, models, and
  project format across desktop and Android where practical.

### Acceptance criteria

- AC-1.1 Repository inspection shows an Apache-2.0 license file and no telemetry
  endpoints in source.
- AC-1.2 With the network interface disabled, first run, project creation,
  editing, autosave, and shutdown complete without error.
- AC-1.3 No code path issues an outbound request during a scripted write
  session; verified by test and by packet capture during manual check.
- AC-1.4 Release artifacts appear only under GitHub Releases for tagged
  versions.

---

## 2. Project records and process

Phase: 1, with owner confirmation gates at phase 6 and post-MVP.

### Purpose

This group defines the documents and statuses that keep a distributed,
owner-governed project traceable. It is a process requirement set: each item is
verified by document inspection.

### Functional requirements

**R-2.1** The project MUST maintain these records: this SRS, the roadmap, the
Future Implementation Registry in Markdown and YAML, the MVP acceptance
checklist, the post-MVP roadmap, the progress record, architecture
documentation, and specifications.

**R-2.2** Every deferred feature MUST carry a permanent registry ID and all
required registry fields, including status, originating requirement citations,
and the phase or wave it targets.

**R-2.3** The registry MUST support these statuses: PROPOSED, APPROVED,
DEFERRED, READY, IN_PROGRESS, BLOCKED, PARTIALLY_IMPLEMENTED, IMPLEMENTED,
TESTED, COMPLETED, CANCELLED. The Markdown and YAML forms MUST agree.

**R-2.4** No feature MAY be marked COMPLETED unless its acceptance criteria are
met and its tests exist and pass.

**R-2.5** Contributors MUST consult the requirements index, roadmap, registry,
and ADRs before starting work, and MUST propose new deferred items as registry
entries rather than out-of-scope edits.

**R-2.6** MVP completion MUST be confirmed explicitly by the owner against the
MVP acceptance checklist. No build, merge, or tag constitutes that confirmation.

**R-2.7** Post-MVP work MUST start only after the owner authorizes the relevant
features or waves.

### Constraints

- Process records live in `docs/` and MUST stay consistent with each other; the
  requirements index is the traceability source (R-28.2).

### Acceptance criteria

- AC-2.1 Every required record exists at its documented path.
- AC-2.2 Every registry entry parses in both formats, has a permanent ID, and
  uses a listed status.
- AC-2.3 No entry shows status COMPLETED without a test result and acceptance
  criteria reference.
- AC-2.4 The checklist carries an owner sign-off section that is unsigned until
  the owner signs it.

---

## 3. Technology stack

Phase: 1.

### Purpose

This group fixes the implementation stack, the rules for changing it, and the
discipline for third-party dependencies.

### Functional requirements

**R-3.1** Core application logic and data access MUST be implemented in Rust.
Business rules MUST NOT live only in the frontend.

**R-3.2** The desktop application shell MUST be Tauri 2. Android capabilities
MUST be verified before Android is committed as a delivery target.

**R-3.3** The frontend MUST use React and TypeScript, and Android MUST get a
dedicated responsive interface rather than a stretched desktop layout.

**R-3.4** Structured data MUST live in SQLite, manuscript text MUST live in
Markdown, and binaries MUST live in asset folders, as specified in
`docs/architecture/DATA_FORMAT.md`.

**R-3.5** AI features MUST run locally through llama.cpp/GGUF, Ollama, or LM
Studio. Model weights MUST NOT be bundled with the application or downloaded
automatically.

**R-3.6** Business logic, models, and project format MUST be shared between
desktop and Android wherever practical; divergence MUST be recorded in an ADR
or specification section.

**R-3.7** Changing the stack requires an ADR, and requires owner approval when
the change is architectural.

**R-3.8** Every dependency MUST be reviewed for maintenance state, security
record, compatibility, and license before adoption. Dependencies MUST be avoided
when the standard library or existing code suffices.

### Constraints

- The environment limits above bind verification: Rust core tests run on the
  workstation, shell linking runs in CI, Android runs nowhere yet (R-29.1).
- Zig 0.14.1 supplies the C compiler and linker on this workstation; builds
  elsewhere use the system toolchain.

### Acceptance criteria

- AC-3.1 `cargo test` passes for `crates/istorya-core` on the workstation.
- AC-3.2 CI builds `src-tauri` with the documented system libraries.
- AC-3.3 ADRs exist for every architectural decision; each includes context,
  problem, options, decision, tradeoffs, and consequences (R-26.3).
- AC-3.4 The dependency list is pinned and recorded with licenses.

---

## 4. Platform, workspaces, onboarding

Phase: 1 for local profile, workspaces, opening, directories, and onboarding;
phase 4 and 5 for the Android items.

### Purpose

This group defines how a user gets from a fresh installation to a working
project, how projects are organized on disk, and how Android relates to the
desktop installation.

### Functional requirements

**R-4.1** An installation MUST hold exactly one local user profile. The
application MUST NOT offer account creation or profile switching in the MVP.

**R-4.2** The application MUST support multiple workspaces, MUST support
multiple projects per workspace, and MUST provide a project library listing
projects with at least a title, word count, and last activity.

**R-4.3** The application MUST open existing project folders and portable
project packages selected from the file system, and MUST reject paths outside
the chosen location with an `unsafe_path` error.

**R-4.4** Project directories MUST be user-configurable in settings, and
changing the directory MUST NOT orphan existing projects already known to the
library.

**R-4.5** First launch MUST run a guided setup that covers theme selection,
project directory, AI opt-in or decline, creating or importing a project,
optional device pairing, and preferences. Every step MUST be skippable except
where a choice is required to continue, and the wizard MUST be re-runnable from
settings.

**R-4.6** Android MUST pair with the desktop by scanning a QR code over the same
Wi-Fi network, MUST allow offline editing when the network is absent, and MUST
sync automatically on reconnect (details in group 17).

**R-4.7** Android tablets MUST support map and graph creation. A view-only
tablet experience does not satisfy this requirement.

**R-4.8** The desktop MUST act as the local sync host, including while its
window is minimized or backgrounded, subject to the user's pairing settings.

### Constraints

- One profile per installation means preferences are per machine, except where
  they travel in a project package.
- The first-run wizard is the only path that can change AI consent from unset
  (ARCHITECTURE, AI consent boundary).

### Acceptance criteria

- AC-4.1 Fresh install shows the setup wizard and reaches an empty library in
  fewer than seven interactions.
- AC-4.2 Creating a second workspace and a third project works without
  restarting; the library lists all of them.
- AC-4.3 Selecting a folder that contains no manifest offers to create or import;
  selecting a file outside the allowed root is rejected with a path error.
- AC-4.4 QR pairing from a second device completes on a LAN with no internet
  uplink. This check runs in phase 5 and on CI or a release machine, because the
  workstation here cannot build the shell.

---

## 5. Performance and resources

Phase: 1, with hardware detection and indexing extending to phases 2 and 3.

### Purpose

This group sets the hardware floor and the rules that keep the application
responsive on it. It is the performance half of the non-functional
requirements; section 30 restates the measurable targets.

### Functional requirements

**R-5.1** The application MUST target an ordinary 2023 office laptop and MUST
reach feature-complete operation on 8 GB RAM class hardware. No MVP feature
MUST require more memory than that class allows for interactive use.

**R-5.2** The application MUST detect available hardware, use GPU acceleration
where available, and fall back to CPU execution where it is not (AI workloads,
phase 3).

**R-5.3** A configurable low-resource mode MUST reduce background work, defer
indexing, simplify rendering, and limit concurrent jobs. Toggling it MUST take
effect without a restart for the scheduling changes, and MUST be recorded in
settings.

**R-5.4** The application MUST use lazy loading, incremental indexing,
background task prioritization, configurable caching, and thumbnail management
for large libraries.

**R-5.5** Map and graph rendering MUST be memory-conscious: node counts, image
sizes, and zoom levels MUST NOT cause unbounded memory growth.

**R-5.6** Background work MUST never block writing. The active editor MUST hold
priority over indexing, backups, sync, and AI jobs.

### Constraints

- Background tasks run under the scheduler that also enforces low-resource mode.
- Any measurement claims MUST state hardware, dataset, and method (R-26.4).

### Acceptance criteria

- AC-5.1 On an 8 GB machine, opening a 50-chapter project and typing for ten
  minutes shows no editor stalls attributable to background tasks.
- AC-5.2 Typing latency stays interactive while a search index rebuild runs;
  measured by automated test on a synthetic project.
- AC-5.3 Low-resource mode reduces measured concurrent background jobs to the
  configured limit.
- AC-5.4 Memory use for a 2,000-node graph stays within a documented ceiling
  (phase 4).

---

## 6. Storage and data integrity

Phase: 1 for storage structure, transactions, migrations, integrity, and
documentation; phases 2 and 3 for external-change reconciliation, canon
branches, search, and AI-disabled indexing.

### Purpose

This group defines where every kind of data lives, the hierarchy of the story
model, the rules that keep files readable outside the application, and the
integrity machinery that protects years of writing.

### Functional requirements

**R-6.1** Manuscript chapters, scenes, and independent writing documents MUST
be stored as Markdown files. Prose MUST NOT exist only inside the database.

**R-6.2** SQLite MUST hold wiki data, relationships, custom fields, references,
reveal conditions, canon branches, and settings.

**R-6.3** Images, maps, attachments, and imported resources MUST be stored in
asset folders.

**R-6.4** Project metadata and configuration files MUST hold format
identification and the information needed to reconstruct the project layout.

**R-6.5** Each project MUST have its own SQLite database file. Projects MUST NOT
share a database.

**R-6.6** The data model MUST follow the hierarchy workspace > project > story >
book or volume > chapter > scene, and MUST additionally support research,
notes, and other resources at project level.

**R-6.7** Each chapter MUST be its own Markdown file; scenes MAY be nested
Markdown files under their chapter.

**R-6.8** Manuscript files MUST use standard Markdown with optional YAML front
matter; complex metadata MUST live in SQLite rather than in ad-hoc markup.

**R-6.9** Manuscript files MUST remain readable and editable in ordinary
Markdown editors, including after the application has rewritten them.

**R-6.10** The application MUST offer rich-text editing without requiring the
author to type Markdown syntax (phase 2).

**R-6.11** Chapters and scenes MUST have stable identifiers independent of their
titles, and file names MUST derive from identifiers so retitling never moves a
file.

**R-6.12** Database writes MUST use transactions; schema versions MUST be
tracked; migrations MUST be recorded; and a backup MUST be taken before any
migration runs.

**R-6.13** The application MUST provide integrity checks and recovery
procedures, MUST repair only what is safe to repair automatically, and MUST ask
for confirmation before any destructive repair.

**R-6.14** The application MUST monitor external file and Markdown changes,
auto-reconcile changes it can merge safely, and ask the user on risky ones
(phase 2).

**R-6.15** Canon branches MUST form a hierarchy with inheritance and per-branch
overrides (phase 2).

**R-6.16** Resource references MUST be project-relative by default; external
resources MUST be linked explicitly and flagged as external.

**R-6.17** Project formats MUST be versioned and MUST declare a minimum
compatible application version; a project newer than the application MUST be
refused with `unsupported_format_version` and never rewritten.

**R-6.18** Data access MUST use lazy loading, database indexes, efficient
chapter loading, and a configurable cache (phase 2).

**R-6.19** Search MUST cover manuscript, wiki, relationships, research, maps,
and attachments through one unified interface (phase 2).

**R-6.20** Semantic search and AI indexing MUST be disabled whenever AI is
disabled (phase 3).

**R-6.21** The project structure, schema, formats, migrations, and recovery
procedures MUST be documented, and the documentation MUST match the
implementation (R-28.2).

### Constraints

- `docs/architecture/DATA_FORMAT.md` is normative for field definitions;
  schema changes require a migration and an update to that file.
- Write safety uses temp file, flush, fsync, and atomic rename as described in
  the architecture document.

### Acceptance criteria

- AC-6.1 A project folder opened in a plain text editor shows readable Markdown
  with valid front matter for every chapter and scene.
- AC-6.2 Renaming a chapter changes only the front matter `title`; the file name
  and identifier are unchanged, and all links to it still resolve.
- AC-6.3 Interrupting a save (process kill during write) leaves either the old
  or the new content, never a truncated file; verified by test.
- AC-6.4 Migrating a schema creates a backup file first, and a forced failure
  mid-migration leaves the database at its previous version.
- AC-6.5 Opening a project with a newer `format_version` fails with the
  documented error and the manifest is byte-identical afterwards.
- AC-6.6 An external edit to a Markdown file while the application is closed is
  detected on next open and reconciled or offered for review.

---

## 7. Editor and writing

Phase: 1 for layout, version history, and autosave-related surface; phase 2 for
rich text, layouts, goals, and focus modes; phase 3 for checks and AI rules.

### Purpose

This group defines the writing surface: how the screen is divided, how the
manuscript is edited, how progress is measured, and the limits on anything that
touches the author's prose.

### Functional requirements

**R-7.1** The main window MUST use a three-panel layout with a binder, an
editor, and an inspector, plus an optional statistics panel. In phase 1 the
inspector MAY show placeholder content that states what it will contain.

**R-7.2** Panels MUST be resizable, hideable, restorable, and rearrangeable;
documents MUST open in tabs and split views; layouts MUST be savable and
restorable to defaults (phase 2).

**R-7.3** The editor MUST be a rich-text editor and MUST manage chapters and
scenes, including multiple books and volumes (phase 2).

**R-7.4** Chapter and scene statuses MUST be customizable by the author
(phase 2).

**R-7.5** The application MUST show word and character counts, reading time,
daily and session goals, streaks, and per-day, per-week, and per-month progress
(phase 2).

**R-7.6** The application MUST offer distraction-free mode, focus mode,
typewriter scrolling, and focus highlighting (phase 2).

**R-7.7** Editor background, fonts, and typography MUST be customizable
(phase 2).

**R-7.8** Version history MUST be built in: the author can inspect and recover
earlier content, and the author controls when versions are recorded. History
MUST NOT be uploaded anywhere.

**R-7.9** The editor architecture MUST accommodate manuscript branching and
alternative versions without a storage redesign (phase 2).

**R-7.10** Spellcheck, grammar, punctuation checks, and wiki continuity checks
MUST be available (phase 3).

**R-7.11** AI MUST NEVER modify the manuscript without explicit approval on
each change, and automatic prose rewriting MUST NOT be a core requirement of
any feature.

### Constraints

- Phase 1 editor is a Markdown text surface with word count and autosave
  (ARCHITECTURE, frontend); the rich-text editor is phase 2.
- Autosave timing lives in group 21.

### Acceptance criteria

- AC-7.1 The three panels can be hidden and restored, and the layout persists
  across restart.
- AC-7.2 Writing 50,000 words in one chapter keeps typing responsive on the
  target hardware (R-5.1).
- AC-7.3 A version is recorded on content change and an earlier version can be
  restored, with the restore itself recorded as a new version.
- AC-7.4 An AI-suggestion flow applies a change only after an explicit user
  approval action; declining leaves the document byte-identical.

## 8. Wiki and worldbuilding

Phase: 2.

### Purpose

This group defines the structured worldbuilding layer: entity types, custom
schemas, field types, character profiles, relationships, and references from
wiki entries back into the manuscript.

### Functional requirements

**R-8.1** The application MUST ship these entity types: character, location,
nation, organization, species, creature, item, weapon, magic or technology,
event, era, religion, language, concept, and a custom type. Users MUST be able to
add their own types.

**R-8.2** The wiki MUST support custom categories, reusable templates, template
inheritance, per-entity field overrides, field validation, required fields,
default values, sections, and configurable layouts.

**R-8.3** Fields MUST support these types: text, rich text, number, date,
boolean, dropdown, multiselect, entity reference, image or attachment, URL,
list, and table.

**R-8.4** Character profiles MUST be configurable and MUST cover identity,
appearance, personality, background, abilities, relationships, goals, secrets,
development, arcs, appearances, images, references, and author notes. The
default profile MUST provide these sections and MUST allow adding, renaming,
and removing them.

**R-8.5** Relationships MUST support custom names, directional and bidirectional
forms, descriptions, dates, reveal conditions, canon branches, and historical
or alternate versions.

**R-8.6** Wiki entries MUST be able to reference documents, URLs, notes, and
specific manuscript passages.

### Constraints

- Wiki data lives in SQLite per R-6.2; wiki documents, if exported as files,
  are derived views and not the source of truth.
- Reveal conditions defined here are consumed by the spoiler engine (group 10).

### Acceptance criteria

- AC-8.1 Creating a custom entity type with three fields, then an entity of that
  type with validation and defaults, survives restart.
- AC-8.2 A template inherited by two entities allows a field override on one
  without affecting the other.
- AC-8.3 A relationship of each supported kind can be created, edited, and
  rendered in the inspector.
- AC-8.4 A wiki entry links to a manuscript passage and the link opens that
  passage after the chapter was retitled.

---

## 9. Entities and automatic linking

Phase: 2, with graph nodes deferring to phase 4.

### Purpose

This group defines entity identity and the machinery that connects prose to the
wiki without breaking when names change.

### Functional requirements

**R-9.1** Every entity MUST have a permanent internal identifier that does not
change when the display name changes.

**R-9.2** Entity identity MUST cover names, aliases, Unicode and multilingual
names, custom fields, relationships, attachments, references, reveal
conditions, canon status, and version history.

**R-9.3** The application MUST detect names and aliases in the manuscript,
automatically link unambiguous matches, and offer suggestions for uncertain
matches.

**R-9.4** The application MUST support manual linking, ambiguity resolution,
per-occurrence exceptions, configurable matching rules, and MUST keep links
intact across renames.

**R-9.5** Link storage MUST be hybrid: a readable, Markdown-compatible reference
in the document plus structured metadata in the database.

**R-9.6** Renaming an entity MUST NOT break any reference. Deleting an entity
MUST warn, MUST preserve unresolved links as inert markers, MUST offer replace
or remove actions, and MUST NEVER delete prose.

**R-9.7** Graph nodes and map markers MUST reference wiki entities by
identifier and MUST NOT duplicate entity data.

### Constraints

- Matching runs in the background and MUST respect R-5.6 (never block writing)
  and R-10.8 (filter before reader-facing surfaces).
- Ambiguity defaults to suggestion, never to automatic linking of a contested
  name.

### Acceptance criteria

- AC-9.1 Auto-linking a repeated name links every occurrence in a 20-chapter
  manuscript and reports counts; performance stays within the search budget.
- AC-9.2 Renaming an entity updates its suggestions; existing links resolve to
  the same identifier and no document is rewritten except the link metadata.
- AC-9.3 Deleting a linked entity leaves the prose byte-identical and shows
  unresolved-link markers with replace and remove actions.
- AC-9.4 Unicode names with combining marks and non-Latin scripts are detected
  correctly in a fixture test.

---

## 10. Spoiler and progression engine

Phase: 3, with the leak suite gate extending to phase 6 releases.

### Purpose

This group defines the security boundary for spoilers: one engine, one decision
per subject, applied to every path that can leak. It is the most
test-critical group in the specification.

### Functional requirements

**R-10.1** A central spoiler engine MUST govern every read, display, search,
export, AI, plugin, and cache path. No consumer MAY implement its own visibility
logic.

**R-10.2** The system MUST support five visibility states: public,
progression-locked, author-only, hidden indefinitely, and custom, with
inheritance and per-field overrides.

**R-10.3** Reveal conditions MUST support chapter, scene, book, event, manual
reveal, and custom markers, composed with nested AND, OR, and NOT operators.

**R-10.4** Conditions MUST apply independently to fields, relationships, and
source references.

**R-10.5** Progression MUST be maintained per canon branch; chapters and scenes
MUST keep stable identifiers; restructuring MUST produce a progression-impact
report before changes are committed.

**R-10.6** A project MUST support multiple independent reader profiles with
separate progression state.

**R-10.7** Author controls MUST include manual reveal and conceal, temporary
overrides, reset, preview as reader, preview by branch, audit history, and
revert.

**R-10.8** Filtering MUST happen before data reaches reader-facing interfaces,
covering entries, search, suggestions, autocomplete, history, recents, related
items, counts, graphs, markers, notifications, summaries, AI context, exports,
plugins, and caches.

**R-10.9** The existence of unrevealed entities MUST be hidden by default, and
reader components MUST never receive filtered-then-hidden rows; the repository
layer returns only permitted rows.

**R-10.10** The application MUST include a Spoiler Audit tool covering fields,
relationships, references, graphs, maps, summaries, AI outputs, and reader
exports.

**R-10.11** A dedicated spoiler-leak test suite MUST exist, and a confirmed leak
MUST block release.

### Constraints

- The architecture reserves `canon_branches`, `reader_profiles`, and
  `progression` tables in schema v1; the engine itself is phase 3.
- The boundary rule from ARCHITECTURE applies: repository functions accept a
  `Viewer` and return only permitted rows.

### Acceptance criteria

- AC-10.1 For a profile partway through a book, every reader-facing surface in
  the product returns the same visibility decision for the same subject; tested
  per surface in the leak suite.
- AC-10.2 A deliberately seeded unrevealed entity does not appear in search
  results, counts, graph payloads, map markers, notifications, exports, or AI
  context in any leak-suite case.
- AC-10.3 Nested condition trees evaluate correctly against fixture progressions,
  including NOT over an unrevealed branch.
- AC-10.4 The progression-impact report lists every affected condition after a
  chapter reorder; refusing the report path fails the operation.
- AC-10.5 A leak-suite failure fails CI and marks the release blocked (R-25.10).

---

## 11. Reader mode

Phase: 3, with exports in phase 5.

### Purpose

This group defines the reader-facing presentation: a spoiler-safe way to read
and browse the work with progress tracked per reader profile.

### Functional requirements

**R-11.1** Reader mode MUST present a spoiler-safe experience: filtered wiki
sidebar, navigation, search, graphs, bookmarks, and annotations, all evaluated
by the spoiler engine.

**R-11.2** Reader profiles MUST be independent, each with its own progress, and
MUST support both automatic progression and manual progression control.

**R-11.3** The author MUST have a spoiler-preview mode that shows the work as a
chosen profile at a chosen progression point.

**R-11.4** Reader layouts MUST include book view, continuous scrolling, and
distraction-free view, with preferences for font, theme, spacing, background,
typography, and full screen.

**R-11.5** Exports MUST be spoiler-filtered to PDF, EPUB, and HTML, including
appendices and references, and a spoiler-safe companion guide MUST be exportable
(phase 5).

### Constraints

- Reader mode consumes filtered data only; it performs no filtering of its own
  beyond presentation choices (R-10.8).
- Export rendering runs through the same engine as on-screen reading.

### Acceptance criteria

- AC-11.1 With a profile at a mid-book position, reader mode shows no content
  beyond that position in the sidebar, search, or graphs; verified by the leak
  suite.
- AC-11.2 Two profiles advance independently and do not affect each other's
  progress after restart.
- AC-11.3 The author preview switches profiles and progression points without
  altering any stored profile state.
- AC-11.4 An EPUB and a PDF exported at the same progression point contain the
  same visible content as the on-screen reader.

---

## 12. Visualizations

Phase: 4.

### Purpose

This group defines the graph family of views: relationship maps, family trees,
timelines, and knowledge graphs, and their binding to wiki data.

### Functional requirements

**R-12.1** The application MUST provide character relationship maps, family
trees, faction maps, geography relationships, timelines, event dependencies,
and knowledge graphs.

**R-12.2** Layouts MUST include automatic, freeform, hierarchical, circular,
and timeline modes, with configurable node shapes, icons, colors, and filters.

**R-12.3** Graph edits MUST sync bidirectionally with the wiki, and destructive
graph edits MUST require confirmation.

**R-12.4** Visualization data MUST obey spoiler and canon restrictions on every
node, edge, and label.

### Constraints

- Graph data references entities by identifier (R-9.7); rendering MUST be
  memory-conscious (R-5.5).

### Acceptance criteria

- AC-12.1 Each listed visualization renders from fixture data and survives
  layout switching without data loss.
- AC-12.2 An edge added in a graph appears in the wiki relationship list and
  vice versa within one session.
- AC-12.3 For a restricted profile, the graph payload contains only permitted
  nodes and edges; the payload size matches the leak-suite expectation.
- AC-12.4 Deleting a node from a graph asks for confirmation and, on
  confirmation, follows the entity deletion rules of R-9.6.

---

## 13. Fantasy map editor

Phase: 4.

### Purpose

This group defines the map editor: what can be drawn, how maps are organized
and versioned, how they export, and how they behave on tablets.

### Functional requirements

**R-13.1** The editor MUST support world, continent, country, and region maps,
and its architecture MUST allow cities, dungeons, interiors, and battle maps
later without redesign.

**R-13.2** The editor MUST support terrain, mountains, forests, deserts,
rivers, lakes, oceans, biomes, roads, borders, labels, icons, layers, opacity,
grids, assets, undo and redo, and version history.

**R-13.3** Imported images MUST be usable as backgrounds with overlays,
converted automatically where feasible, and traceable manually where not;
incomplete conversion MUST be explained to the user.

**R-13.4** The rendering model MUST be hybrid vector and raster with
resolution-independent coordinates, square, hex, or custom grids, brushes,
textures, and presets.

**R-13.5** Layers MUST support groups, nesting, visibility, locking, opacity,
ordering, blend modes, duplication, naming, import and export, and templates.

**R-13.6** Bundled assets MUST be free and open, user imports MUST be
supported, and license and attribution data MUST be tracked; the application
MUST NOT assume redistribution rights for user-imported assets.

**R-13.7** Maps MUST support parent and child maps, wiki-linked markers, entity
creation from markers, and optional coordinates, scale, distance, elevation,
area, routes, and fictional units.

**R-13.8** The editor MUST create automatic snapshots, named versions,
comparison views, layer-level and whole-map restore, and version descriptions.

**R-13.9** Export MUST cover PNG, JPEG, SVG where applicable, and PDF, with
high resolution, transparency, layer selection, custom dimensions, print
layout, legends, and scale.

**R-13.10** Map editing MUST work on desktop and Android tablets with touch,
stylus, pressure, keyboard, and mouse input as available.

**R-13.11** Marker visibility MUST depend on progression, and the author MUST be
able to preview the map at a chosen progression point.

**R-13.12** The application MUST warn about continuity conflicts between
geography and the manuscript, wiki, or recorded history.

### Constraints

- Map data tables (`maps`, `map_layers`, `map_markers`) are reserved in schema v1
  and arrive with a migration in phase 4.
- Map storage uses asset folders (R-6.3) with project-relative paths (R-6.16).

### Acceptance criteria

- AC-13.1 A map with ten layers, a grid, and 200 markers opens, undoes, redoes,
  and restores a named version without visual difference.
- AC-13.2 Importing a raster background, tracing two features, and exporting a
  high-resolution PDF produces the documented layer selection and scale bar.
- AC-13.3 Tablet editing with touch and stylus produces strokes with pressure
  variation where the device reports it. This check requires device hardware and
  is not run on the workstation.
- AC-13.4 A marker hidden by progression is absent from the author preview at
  that progression point and from reader-facing exports.

## 14. Local AI

Phase: 3.

### Purpose

This group defines local AI: consent, runtimes, the local AI manager, task
assignments, indexing, assistants, findings, scheduling, permissions, and
evaluation. Every statement is subordinate to one rule: AI off means no AI
activity of any kind.

### Functional requirements

**R-14.1** AI MUST be local by default. Users install models themselves;
Istorya MUST NOT bundle weights or download them.

**R-14.2** Onboarding MUST include an explicit AI opt-in. Declining MUST disable
all AI application-wide through the service layer, not through UI hiding.

**R-14.3** With AI disabled, the following MUST be blocked: AI panels, checks,
extraction, recognition, embeddings, semantic search, indexing, continuity
analysis, summaries, recommendations, background AI jobs, model loading,
runtime initialization, local and external AI requests, and plugin AI.

**R-14.4** All non-AI features MUST keep working when AI is off, and AI MUST be
re-enabled only by an explicit user action.

**R-14.5** Automated tests MUST verify complete AI inactivity after opt-out,
covering runtime init, loading, indexing, embeddings, jobs, plugin AI, and
requests (this is the R-25.5 suite).

**R-14.6** The application MUST support GGUF/llama.cpp, Ollama, and LM Studio,
with runtime and model detection plus manual registration of installations the
detector misses.

**R-14.7** A central Local AI Manager MUST own detection, connection,
registration, compatibility checks, task assignments, and availability status.

**R-14.8** Tasks MUST be assignable per capability: reasoning, writing analysis,
extraction, recognition, embeddings, summarization, continuity, research, and
classification, with per-project overrides.

**R-14.9** A compatibility registry and resource manager MUST provide hardware
detection, resource estimates, avoidance of concurrent heavy loads, idle
unload, concurrency limits, and presets.

**R-14.10** Each project MUST get an isolated AI index with incremental updates
and inspectable context sources; indexes MUST NOT be shared across projects.

**R-14.11** The application MUST support session context, project knowledge, and
persistent user instructions organized into reusable profiles.

**R-14.12** Assistants MUST cover writing, continuity, worldbuilding, research,
import, and project tasks, each with a global toggle and per-feature toggles.

**R-14.13** A Findings Center MUST list findings with source, confidence, and
severity, and MUST support accept, reject, dismiss, postpone, filter, group, and
track actions.

**R-14.14** AI work MUST be schedulable manually, after save, after N edits, on
close, on an interval, or before export, and MUST run without blocking the
editor, with cancel, timeout, retry, and local logs.

**R-14.15** Granular AI permissions MUST distinguish author and reader access,
MUST enforce spoiler rules on AI context, MUST gate any external processing
behind opt-in, and MUST be surfaced in a Security Dashboard.

**R-14.16** Task-specific evaluations MUST exist for extraction, structured
output, date conflicts, context fidelity, summarization, and spoiler adherence.

### Constraints

- The `AiGate` consent boundary from ARCHITECTURE is normative: `Unset` and
  `Disabled` deny every capability with `ai_disabled`; the shell MUST call
  `AiGate::ensure` before any runtime construction or request.
- External processing (R-14.15) also requires the owner approval defined in
  R-29.2 before it can ship.
- No bundled weights (R-3.5) means first AI use requires a model the user
  already has; the UI MUST say so plainly.

### Acceptance criteria

- AC-14.1 With consent `Unset` or `Disabled`, tests observe zero runtime
  initialization, zero model loads, zero index writes, and zero outbound
  requests across a full feature sweep; this is the R-25.5 suite.
- AC-14.2 Re-enabling AI requires a settings action, and after re-enable the
  manager detects a registered runtime and lists available models.
- AC-14.3 A project AI index built for one project contributes nothing to a
  second project's answers; verified with fixture projects.
- AC-14.4 AI scheduling runs in the background while typing continues; a cancel
  request stops a running job within the configured timeout.
- AC-14.5 For a restricted reader profile, the AI context payload excludes every
  unrevealed item; verified in the leak suite (R-10.11).
- AC-14.6 Each evaluation in R-14.16 has a fixture set and a documented pass
  threshold.

---

## 15. Import, export, book production

Phase: 5.

### Purpose

This group defines getting material into and out of the application: format
support, safe import behavior, export targets, and print-ready book production.

### Functional requirements

**R-15.1** Import MUST support DOCX, DOC, PDF, TXT, Markdown, HTML, EPUB, ODT,
and RTF.

**R-15.2** Import MUST organize content automatically, MUST offer an
AI-assisted structure proposal that requires approval before applying, and MUST
import chapter-first with separate extraction of notes and metadata.

**R-15.3** Import MUST NEVER silently replace existing project data; conflicts
MUST be surfaced and resolved by the user.

**R-15.4** Export MUST support PDF, DOCX, EPUB, and HTML for a selection, a
book, or the whole project.

**R-15.5** Book production MUST support title, copyright, dedication, preface,
foreword, table of contents, numbering, headers and footers, templates, and
print-ready PDF output.

### Constraints

- Import with AI assistance is unavailable while AI is disabled (R-14.3);
  non-AI import MUST still work.
- Exports MUST pass the spoiler engine (R-10.8, R-11.5).

### Acceptance criteria

- AC-15.1 A fixture file in each supported format imports into a structured
  draft with chapters at the right level; a test covers each format.
- AC-15.2 Importing into a project that already contains content changes no
  existing file without an explicit conflict resolution choice.
- AC-15.3 An exported EPUB validates against the EPUB checker and opens in two
  independent readers.
- AC-15.4 A print-ready PDF carries the selected template, front matter, TOC
  with correct page numbers, and headers.

---

## 16. Plugins

Phase: post-MVP. Not authorized until the owner approves the plugin wave.

### Purpose

This group defines the plugin platform. Every statement here describes approved
design scope that is planned for a post-MVP wave, and no work on it may start
before R-2.7 is satisfied.

### Functional requirements

**R-16.1** A plugin browser MUST list official, community, and locally imported
plugins.

**R-16.2** Plugins MUST run sandboxed: WASM for Rust plugins, a restricted
JavaScript and TypeScript runtime otherwise, with no unrestricted operating
system access.

**R-16.3** Permissions MUST be granular and project-specific, classified as
required, optional, or conditional, and MUST be inspectable, restrictable, and
revocable by the user.

**R-16.4** Plugin metadata MUST include developer, versions, platforms,
permissions, dependencies, license, changelog, repository, and integrity data,
plus trust labels that are explicitly not safety guarantees.

**R-16.5** Updates MUST be user-controlled, with compatibility and dependency
checks, rollback, and a backup before any data-changing update.

**R-16.6** SDKs MUST exist for TypeScript and Rust, covering panels, editor
integration, wiki types, graphs, maps, import and export, AI, commands,
settings, documentation, and templates.

**R-16.7** Plugins MUST inherit the security, privacy, isolation, spoiler, and
AI opt-out rules of the host, MUST NOT receive raw SQLite access, and MUST be
subject to safe mode, resource limits, and termination.

### Constraints

- `plugin_registry` and `plugin_permissions` tables are reserved and arrive
  with a post-MVP migration.
- Plugin AI is blocked whenever AI is disabled (R-14.3).

### Acceptance criteria

- AC-16.1 A plugin attempting an unauthorized filesystem or network call is
  denied by the sandbox in a test; the denial is visible to the user.
- AC-16.2 A plugin that queries spoiler-restricted data through any API receives
  only permitted rows; covered by the leak suite extension.
- AC-16.3 Revoking a permission stops the corresponding capability without
  restarting the application.
- AC-16.4 An interrupted update restores the previous plugin version and data.

---

## 17. Local synchronization

Phase: 5.

### Purpose

This group defines device pairing, background sync on the local network,
transport security, conflict handling, and manual transfer packages.

### Functional requirements

**R-17.1** Pairing MUST use a QR code on the same Wi-Fi network, MUST establish
a secure local connection, MUST allow revoking paired devices, and MUST scope
access per project.

**R-17.2** Sync MUST support automatic and manual modes over selected projects,
MUST queue offline edits, MUST sync on reconnect, and MUST keep the desktop
host running in the background (R-4.8).

**R-17.3** Transport MUST be encrypted; credentials MUST be stored securely;
encrypted backups, project encryption, an app lock, and a project password MUST
be available as options.

**R-17.4** Conflicts MUST preserve both versions, MUST support paragraph-level
comparison, side-by-side review, manual merge, and MUST record each resolution.

**R-17.5** Manual transfer packages for USB and similar media MUST be encrypted
and MUST follow the same conflict rules on import.

### Constraints

- Sync is designed in ARCHITECTURE as an authenticated TLS endpoint on the LAN;
  changes travel as document IDs plus content hashes.
- No paid hosting anywhere (R-1.4); sync is peer-to-peer on the local network.

### Acceptance criteria

- AC-17.1 Pairing succeeds on a LAN without internet and fails cleanly when the
  certificate fingerprint or token does not match.
- AC-17.2 Edits made offline on two devices produce two preserved versions and
  a merge UI after reconnect; no version is lost in an automated test.
- AC-17.3 A revoked device cannot reconnect and receives no project data.
- AC-17.4 With sync traffic captured on the wire, content is unreadable without
  the pairing credential.

---

## 18. Backups, recovery, archiving

Phase: 5.

### Purpose

This group defines how data survives mistakes: automatic and manual backups,
selective restore, archiving with a deletion grace period, and portable
packages.

### Functional requirements

**R-18.1** Backups MUST be configurable and MUST occur automatically before
major changes, on schedule, after edits, and before sync, import, and export;
manual backup MUST also be available.

**R-18.2** Restore MUST operate on individual files, chapters, books, or whole
projects, and MUST allow comparing versions without restoring.

**R-18.3** Deleted stories, wiki entries, and resources MUST be archived;
permanent deletion MUST default to 60 days, MUST be configurable, and users
MUST be able to restore early or delete early.

**R-18.4** Portable packages MUST carry manuscripts, wiki, maps, assets, and
metadata; full backups MUST additionally include history, settings,
recoverable data, and AI indexes.

### Constraints

- Pre-migration backups (`VACUUM INTO`) are mandatory and separate from user
  backups (R-6.12).
- Backups stay local; none is uploaded (R-1.1).

### Acceptance criteria

- AC-18.1 After a simulated failed migration and a simulated file corruption,
  restore returns the project to a consistent, openable state in a test.
- AC-18.2 Version comparison shows a diff without changing the working copy.
- AC-18.3 An archived entry disappears from normal views, remains restorable for
  the configured period, and is purged only after that period or explicit
  early deletion.
- AC-18.4 A portable package opened on a second machine reproduces manuscripts,
  wiki, maps, and assets with intact identifiers.

---

## 19. Collaboration (future)

Phase: post-MVP. Not authorized until the owner approves the collaboration
wave.

### Purpose

This group records the collaboration direction so that current architecture
decisions do not foreclose it. It is a future scope group.

### Functional requirements

**R-19.1** The architecture MUST anticipate simultaneous editing,
contributors, comments, suggested revisions, roles, invitations, ownership,
activity logs, and approval workflows, without requiring a storage or identity
redesign when the wave starts.

**R-19.2** Collaboration MUST NOT require paid hosting; local network and
peer-to-peer operation come first, with self-hosted options later.

### Constraints

- No collaboration UI may ship in the MVP (R-23.1 scope; R-2.7 authorization).
- Identity for collaborators is a design input recorded when the wave opens,
  with owner approval under R-29.2 if it changes the security model.

### Acceptance criteria

- AC-19.1 An architecture review note records how each collaboration capability
  maps onto the current schema, before any implementation begins.
- AC-19.2 A peer-to-peer prototype, when built, completes a two-device session
  with no third-party service involved.

---

## 20. Accessibility and customization

Phase: 1 for the base capabilities, phase 6 for full verification.

### Purpose

This group defines accessibility and personalization: keyboard access, screen
readers, visual options, and theming. Section 30 carries the measurable
accessibility targets.

### Functional requirements

**R-20.1** All functionality MUST be reachable by keyboard, shortcuts MUST be
customizable, shortcut profiles and a visual editor MUST be provided, and
screen-reader support MUST be present on core workflows.

**R-20.2** The application MUST offer high contrast, interface scaling, font
customization, reduced motion, color-blind-safe indicators, and accessible
labels on controls and images.

**R-20.3** Themes and layouts MUST be configurable and MUST persist.

### Constraints

- Reduced motion and theme settings exist in phase 1 surface (PRODUCT.md);
  full verification is phase 6 (R-25.7).
- No emoji in product chrome and no color-only status indicators (visual
  direction in PRODUCT.md).

### Acceptance criteria

- AC-20.1 Every MVP workflow completes using only the keyboard; verified by
  automated checks plus a manual pass.
- AC-20.2 A screen-reader pass over first run, library, workspace, and settings
  announces every control with a meaningful label.
- AC-20.3 High-contrast and reduced-motion settings change rendered output in a
  screenshot test.
- AC-20.4 Zoom to 200% interface scale keeps primary actions reachable without
  horizontal scrolling at the supported window size.

---

## 21. Autosave and crash recovery

Phase: 1.

### Purpose

This group defines how typed text is protected: autosave timing, crash
detection, and local-only diagnostics.

### Functional requirements

**R-21.1** The manuscript MUST autosave after five seconds of inactivity, with
the interval user-configurable (settings), and MUST save promptly on blur and
close.

**R-21.2** The application MUST detect crashes, show a recovery screen on next
start, and let the user review and restore each recoverable document.

**R-21.3** Diagnostics MUST stay local with no automatic upload; the user MUST
be able to copy a report and submit an issue to GitHub manually.

### Constraints

- Recovery journals live in `.istorya/recovery/` and are cleared on successful
  save (DATA_FORMAT).
- Version snapshots are throttled to one per document per 60 seconds unless the
  save is explicit.

### Acceptance criteria

- AC-21.1 Typing, pausing five seconds, and inspecting the project shows the
  saved file content matching the editor.
- AC-21.2 Killing the process mid-edit produces a recovery entry that appears on
  next launch and restores the unsaved text.
- AC-21.3 During a crash-recovery session, no network request occurs; verified
  by test and packet capture.
- AC-21.4 The diagnostics report can be copied to the clipboard and contains
  no manuscript prose beyond what the user can see in the report preview.

## 22. Security

Phase: 1 for review practice and boundary rules; phase 6 for release-time
audits.

### Purpose

This group defines security practice and the product's hard security
boundaries: no unauthorized transfer, no cross-project leakage, no silent
destruction. Section 30 restates the security and privacy targets.

### Functional requirements

**R-22.1** The project MUST evaluate Skill Security Reviewer, Cloudflare
Security Audit, and CodeRabbit-style automated review; for each tool adopted,
availability MUST be verified and versions MUST be pinned to reviewed
releases.

**R-22.2** Third-party skills MUST be reviewed before installation for
malicious instructions, scripts, obfuscation, credential theft, and
exfiltration vectors; unreviewed skills MUST NOT be installed.

**R-22.3** Significant changes MUST receive a security-focused review, and PR
review, architectural audits, authentication, the plugin sandbox, and AI and
filesystem behavior MUST receive dedicated security testing.

**R-22.4** The application MUST NOT transfer data externally without explicit
authorization, MUST NOT emit telemetry, MUST NOT auto-upload crash reports, and
MUST NOT grant unrestricted access to plugins or AI.

**R-22.5** The application MUST prevent cross-project leakage, spoiler bypass,
unsafe file operations, and silent destructive changes.

**R-22.6** Dependency and tooling audits MUST run before releases, and the
application and its integrations MUST operate with least privilege.

### Constraints

- Path containment (DATA_FORMAT) is the implementation of R-22.5 for file
  access: every path is normalised and checked against the canonical project
  root, and symlinks resolving outside it are rejected.
- Crash and diagnostics behavior is fixed by R-21.3; review tools must not
  reintroduce automatic upload.

### Acceptance criteria

- AC-22.1 A network watch during first run, project creation, editing, backup,
  and export shows no outbound traffic without a user-initiated action.
- AC-22.2 Path traversal, absolute-path, and symlink escape attempts all fail
  with `unsafe_path` in tests.
- AC-22.3 A cross-project test shows no identifier, cache, or search result
  crossing between two open projects.
- AC-22.4 The release audit report lists every dependency with version and
  license and records no unresolved critical or high findings (R-25.10).

---

## 23. MVP scope

Phase: 1 through 6.

### Purpose

This group fixes what the MVP contains and how scope may move.

### Functional requirements

**R-23.1** The MVP MUST include all twelve approved modules, and each MUST be
genuinely usable end to end. The module list used by the MVP acceptance
checklist is recorded there; it is derived from the requirement groups below,
because the index states the count and not the enumeration.

**R-23.2** Advanced capabilities inside a module MAY defer only through a
registry entry with a permanent ID and status; nothing may be silently removed
from scope.

### Constraints

- Module deferrals MUST remain visible in the registry and MUST be cited in the
  release notes of the MVP tag.
- "Genuinely usable" means a real author can complete the workflow with test
  data that is not part of the shipped product (R-26.4).

### Acceptance criteria

- AC-23.1 The MVP checklist contains twelve module sections, each with
  requirement IDs and evidence types, and every index ID for phases 1 to 6
  appears under exactly one module or a cross-cutting group.
- AC-23.2 Every deferred capability has a registry ID; no index requirement for
  phases 1 to 6 is absent from both the checklist and the registry.

---

## 24. Roadmap

Phase: applies to all phases.

### Purpose

This group governs the roadmap document itself: six phases with defined content
and no forward claims.

### Functional requirements

**R-24.1** Phase 1 MUST cover the core foundation: Rust and Tauri structure,
shared models, SQLite, Markdown, workspaces, projects, autosave, onboarding,
the AI opt-in foundation, settings, and integrity.

**R-24.2** Phase 2 MUST cover writing and knowledge: editor, chapters and
scenes, wiki, fields and templates, relationships, linking, canon, versions,
and search.

**R-24.3** Phase 3 MUST cover story intelligence: progression, visibility,
reveal conditions, profiles, spoiler-safe search, Reader Mode, audit, the AI
foundation, and findings.

**R-24.4** Phase 4 MUST cover visual worldbuilding: relationship maps, family
trees, faction maps, timelines, graphs, the map editor, hierarchical maps, and
markers.

**R-24.5** Phase 5 MUST cover portability: import and export, book production,
sync, conflicts, backup and restore, archive, themes, and plugin foundations.

**R-24.6** Phase 6 MUST cover stabilization: cross-platform tests,
performance, accessibility, security, migrations, backups, documentation,
packaging, CI, and releases.

### Constraints

- Roadmap status lines MUST distinguish in-progress from planned work
  (R-28.2).
- Post-MVP work follows the owner approval gate in R-2.7 and R-29.2.

### Acceptance criteria

- AC-24.1 The roadmap document lists all six phases with deliverables, exit
  criteria, and mapped requirement IDs.
- AC-24.2 Only Phase 1 is described as in progress; no later phase is described
  as delivered in any project document.

---

## 25. Testing

Phase: 1 for the base test strategy; suites and gates accumulate through
phases 3, 5, and 6.

### Purpose

This group defines the test obligations that make every other requirement
checkable.

### Functional requirements

**R-25.1** Unit, integration, end-to-end, and acceptance tests MUST exist at
every stage, and new behavior MUST arrive with tests (R-26.4 forbids untested
claims).

**R-25.2** Playwright MUST cover desktop workflows; a WebdriverIO Tauri service
MUST be used where needed; Robolectric MUST cover Android logic; hardware
features MUST be covered on emulator or device tests.

**R-25.3** A cross-platform test matrix MUST exist, with unsupported
functionality documented per platform.

**R-25.4** A spoiler-leak suite MUST cover search, autocomplete, wiki, graphs,
maps, AI, exports, notifications, plugins, caches, and background work.

**R-25.5** An AI opt-out suite MUST verify no runtime initialization, loading,
indexing, embeddings, jobs, plugin AI, or requests occur after opt-out.

**R-25.6** Performance measurements MUST cover startup, project open, chapter
load, autosave, search, wiki, maps, graphs, database operations, memory, and
indexing.

**R-25.7** Accessibility testing MUST combine automated checks and manual
passes.

**R-25.8** Tests MUST cover backup, recovery, corruption, interruption,
conflict, restore, and migration scenarios.

**R-25.9** Coverage MUST be measured, with stricter targets for spoiler logic,
authentication, transactions, sync, backups, sandboxing, and AI opt-out.

**R-25.10** Release gates MUST enforce: critical tests pass; no unresolved
critical or high security findings; migrations and backups validated; builds
succeed on the supported matrix; no spoiler leaks; documentation updated.

### Constraints

- Tests for the Tauri shell and Android run in CI or on device hardware; the
  workstation here runs Rust core tests and frontend tests only.
- Coverage targets and their stricter subsets are recorded in the testing
  strategy document.

### Acceptance criteria

- AC-25.1 CI runs unit, integration, and Playwright end-to-end suites on every
  pull request and reports results.
- AC-25.2 The leak suite and the AI opt-out suite are both wired as blocking
  checks; a seeded regression fails them.
- AC-25.3 The performance suite produces recorded numbers for each item in
  R-25.6 with dataset and hardware noted.
- AC-25.4 The cross-platform matrix documents, per platform, what is verified
  and what is unsupported.

---

## 26. Delivery process

Phase: 1, continuous.

### Purpose

This group defines how work ships: milestone contents, repository discipline,
ADR practice, and the definition of done.

### Functional requirements

**R-26.1** Every milestone MUST produce working functionality together with a
build, tests, documentation, ADRs where decisions were made, and progress and
registry updates.

**R-26.2** Before significant changes, the repository and environment MUST be
inspected, and working state MUST be preserved.

**R-26.3** Significant decisions MUST be recorded as ADRs covering context,
problem, options, decision, tradeoffs, and consequences.

**R-26.4** The project MUST NOT contain: fake implementations, placeholders
presented as complete, sample data presented as features, silent scope removal,
unexplained shortcuts, paid dependencies, silent external transfer,
unsafeguarded destructive changes, or untested claims.

**R-26.5** Documentation MUST cover installation, architecture, database,
formats, APIs, SDK, AI, security, testing, user guide, troubleshooting, and
releases.

**R-26.6** Each milestone MUST produce a progress report covering addressed
requirements, features added, tests, security, limits, remaining work, build
status, next milestone, and proposals.

**R-26.7** Commits MUST be meaningful, changes reviewable, tags MUST follow
semantic versioning, changelogs MUST be maintained, and secrets, personal data,
model weights, and build artifacts MUST never be committed.

**R-26.8** Dependencies MUST have license, security, and maintenance reviews,
pinned versions, lockfiles, and documentation for important ones.

**R-26.9** The definition of done for any feature is: implementation, UI, error
handling, tests, security review, documentation, accessibility, platform
verification, and met acceptance criteria.

### Constraints

- Phase 1 status and build results are recorded in the progress record; this
  specification does not restate them.

### Acceptance criteria

- AC-26.1 Each milestone tag carries a progress report entry and a changelog
  section covering the same scope.
- AC-26.2 An ADR exists for every architectural change listed in R-29.2's
  approval categories.
- AC-26.3 A repository scan finds no committed secrets, weights, or build
  output; documented by checklist evidence.

---

## 27. Licensing and distribution

Phase: 1 for licensing; phase 6 for CI breadth, cost control, and the updater.

### Purpose

This group defines the license, continuous integration obligations, CI cost
discipline, and the in-app update mechanism.

### Functional requirements

**R-27.1** The project MUST ship under Apache License 2.0; assets, fonts, icons,
maps, and dependencies MUST be reviewed for license compatibility, and
attribution notices MUST be preserved and distributed.

**R-27.2** GitHub Actions MUST run builds, tests, format and lint checks,
dependency audits, vulnerability checks, static analysis, artifact validation,
and release packaging.

**R-27.3** CI cost MUST be optimized; workflows MUST NOT assume unlimited
minutes (no unbounded matrix expansion, cached toolchains, targeted triggers).

**R-27.4** An integrated updater MUST offer stable, beta, and development
channels, and installation MUST require user confirmation; no automatic
background installs.

### Constraints

- Distribution through GitHub Releases only (R-1.3).
- The updater performs no silent download-install cycle; user confirmation is
  part of the requirement.

### Acceptance criteria

- AC-27.1 Every bundled dependency and asset has a recorded license compatible
  with Apache-2.0 or an explicit documented exception approved by the owner.
- AC-27.2 CI runs the required checks on pull requests and on tags; release
  packaging produces validated artifacts.
- AC-27.3 CI minutes per week stay within the budget recorded in the testing
  strategy; overruns trigger a workflow review.
- AC-27.4 The updater shows channel selection and asks before installing;
  declining leaves the installation unchanged.

---

## 28. Required documentation

Phase: 1 through 6, with accuracy enforced continuously.

### Purpose

This group lists the documents the project must maintain and the rule that they
describe reality.

### Functional requirements

**R-28.1** The project MUST maintain: this SRS, architecture documentation,
ADRs, database and format specification, API and SDK specification, threat
model, AI specification, spoiler specification, testing strategy, roadmap, MVP
acceptance checklist, Future Implementation Registry, post-MVP roadmap,
progress record, installation and user documentation, and release checklist.

**R-28.2** Documentation MUST reflect the implementation; planned work
MUST NOT be described as existing, and no document may imply verification that
was not performed.

### Constraints

- Environment limits (see the top of this document) constrain what any document
  may claim as verified.

### Acceptance criteria

- AC-28.1 Every listed document exists at its documented path with a status
  line naming the phase.
- AC-28.2 A documentation review against the current build finds no statement
  describing a phase 2 to 6 feature as present; discrepancies are logged and
  fixed before release.

---

## 29. Execution and approval

Phase: 1, with approval items applying for the life of the project.

### Purpose

This group defines the order of execution for the project and the decisions
that belong to the owner.

### Functional requirements

**R-29.1** Execution order MUST be: inspect repository and environment, then
requirements and architecture, technology validation, records, plan, then
Phase 1 work.

**R-29.2** The owner MUST approve, before any of these proceed: stack
replacement, feature removal, paid dependencies, licensing change, external
processing, security or privacy changes, and incompatible storage changes.

### Constraints

- Owner approval is recorded in the registry or in the progress record with date
  (UTC) and scope; silence is not approval.

### Acceptance criteria

- AC-29.1 Each category in R-29.2 that has occurred in project history has a
  recorded approval or has not occurred at all.
- AC-29.2 The roadmap contains the owner approval gate between phase 6 and any
  post-MVP wave.

---

## 30. Non-functional requirements

These statements consolidate the non-functional obligations referenced by the
groups above. They are binding even when a group summary is terse.

### 30.1 Performance (with R-5.x)

**NFR-PF-1** Project open for a 50-chapter project MUST complete within a
measured, documented budget on the target 8 GB laptop; the budget is recorded
in the testing strategy and enforced by the performance suite (R-25.6).

**NFR-PF-2** Keystroke-to-paint latency in the editor MUST stay interactive
while background work runs (R-5.6).

**NFR-PF-3** Startup to an interactive window MUST stay within the recorded
budget and MUST NOT initialize AI, sync, or indexing subsystems on the startup
path (R-14.3, R-25.6).

**NFR-PF-4** Memory MUST remain within the recorded ceiling for the largest
supported manuscript, graph, and map (R-5.1, R-5.5).

**NFR-PF-5** Search and wiki queries MUST return within the recorded budgets at
library scale, using indexes and lazy loading (R-6.18, R-6.19).

### 30.2 Accessibility (with R-20.x)

**NFR-A11Y-1** All MVP workflows MUST be operable by keyboard alone, with a
visible focus indicator and a documented shortcut for every primary action
(R-20.1).

**NFR-A11Y-2** Core screens MUST be usable with a screen reader, with controls
exposing accessible names and states (R-20.1, R-20.2).

**NFR-A11Y-3** Text and essential controls MUST meet WCAG 2.2 AA contrast in
light and dark themes; status MUST never be conveyed by color alone
(R-20.2).

**NFR-A11Y-4** Reduced motion MUST disable non-essential animation
(R-20.2), and interface scaling to 200% MUST keep primary actions reachable
(R-20.2).

**NFR-A11Y-5** Automated accessibility checks and manual passes MUST both run
before release (R-25.7).

### 30.3 Security (with R-22.x, R-17.3, R-16.2)

**NFR-SEC-1** No data leaves the machine without an explicit, informed user
action; there is no telemetry and no automatic crash upload (R-1.1, R-22.4).

**NFR-SEC-2** All file access MUST pass path containment; unsafe paths fail
with `unsafe_path` (R-22.5).

**NFR-SEC-3** Sync, pairing, and any future remote interaction MUST use encrypted
transport with credential verification (R-17.3).

**NFR-SEC-4** Plugins and AI MUST run under least privilege with sandboxing and
resource limits (R-16.2, R-16.7, R-22.6).

**NFR-SEC-5** Release MUST meet the R-25.10 gates: no unresolved critical or
high security findings, dependency audit complete (R-22.6).

### 30.4 Privacy (with R-1.x, R-14.15, R-21.3)

**NFR-PRIV-1** The application MUST function with no account, no registration,
and no third-party service account (R-1.4).

**NFR-PRIV-2** User content, diagnostics, and usage data MUST remain on the
local machine unless the user initiates a specific export, backup, or sync
action (R-1.1, R-21.3).

**NFR-PRIV-3** AI processing MUST stay local; any external processing is
opt-in, separately disclosed, and requires owner approval before shipping
(R-14.1, R-14.15, R-29.2).

**NFR-PRIV-4** Project packages and backups MUST be shareable only by user
action, with encryption available for transfer packages (R-17.5, R-18.4).

**NFR-PRIV-5** The product MUST NOT collect usage analytics, crash reports, or
environment fingerprints (R-22.4).

### 30.5 Offline behavior (with R-1.1, R-17.x, R-14.x)

**NFR-OFF-1** Every MVP feature except network-dependent pairing and sync MUST
be fully functional with no network interface present (R-1.1).

**NFR-OFF-2** AI features depend on locally installed runtimes and MUST NOT
trigger downloads; without them, AI surfaces show their installed-state
message and everything else keeps working (R-14.1, R-14.4).

**NFR-OFF-3** Offline edits on any device MUST be preserved and MUST sync on
reconnect without user data loss (R-4.6, R-17.2).

**NFR-OFF-4** Updates are user-initiated through the release channel the user
chose; the application never requires a network check to start (R-27.4,
R-1.1).

### 30.6 Platform support (with R-1.2, R-3.2, R-3.6)

**NFR-PLAT-1** Windows, Linux, and macOS MUST receive equivalent core
functionality; platform differences MUST be documented in the cross-platform
matrix (R-25.3).

**NFR-PLAT-2** Android phones and tablets MUST receive a dedicated responsive
interface with shared business logic and project format where practical
(R-3.3, R-3.6).

**NFR-PLAT-3** Platform claims MUST state verification status honestly:
the Rust core builds and tests on this workstation; the desktop Tauri shell is
authored but not linked here and is built in CI; Android builds a universal debug
APK but has not run on a physical device (ARCHITECTURE environment limits).

**NFR-PLAT-4** Supporting a new platform requires the build, test, packaging,
and documentation entries in R-27.2 and the matrix entry in R-25.3 before the
platform is listed as supported.

---

## Traceability note

Every ID from `docs/requirements/REQUIREMENTS_INDEX.md` appears in the section
matching its index section number: R-1.1 through R-29.2. The MVP acceptance
checklist and the roadmap reference the same IDs. Deferred items carry registry
IDs (recorded generically as `FI-xxx` in roadmap documents) in the Future
Implementation Registry.



