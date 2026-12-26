# Development progress

Last updated: 2026-12-26.

## Milestone status

| Phase | Status | Evidence |
|---|---|---|
| 1. Core foundation | In progress | Core builds and tests pass; Tauri shell builds, passes clippy, and opens an `Istorya` window under X11 with portable WebKitGTK; Android debug APK builds; CI unverified |
| 2. Writing and knowledge | Implemented and tested | Schema v16 wiki, search, mentions, links, rich text, layouts, statistics, canon, versions, external-change review |
| 3. Story intelligence and spoiler protection | In progress | Reader profiles, progression, reveal conditions, audit, AI manager, permissions, evaluations, leak matrix; plugin/cache and graph/map surfaces depend on later phases |
| 4. Visual worldbuilding | In progress | Relationship graphs plus map documents, markers, reader filtering, and author editing |
| 5. Portability and customization | In progress | Sync host, QR camera pairing, project bundle exchange, conflict copies, conflict review, and Android sync surface implemented and verified on the Docker Android emulator; physical-device checks and manual transfer remain |
| 6. Stabilization and release | Not started | None |

Phase 1 is not complete. The core and interface work, and the Tauri shell builds,
passes clippy, and opens an `Istorya` window with portable WebKitGTK under X11.
The configured CI build has not run. The Android project exists under
`src-tauri/gen/android`, builds a debug APK with JDK 17, SDK 37, and NDK 27.3, and
uses an app-private project root.

Phase 2 is implemented and tested. Phase 4 has started with the relationship
graph. Phase 3 is implemented for the surfaces that exist: reader profiles and progression, nested reveal conditions, manual
overrides, reader-safe search, export, bookmarks, annotations, layouts, assistant
context, audit, granular AI permissions, evaluation fixtures, and a combined
leak matrix. Plugin and cache filtering and graph and map audit remain tied to later phases. Reader HTML, EPUB, and PDF exports are
implemented.

## Implemented in this milestone

### Project and storage

- `Project::create`, `Project::open`, and `Project::list_projects` with
  `istorya.yaml`, format version checks, and refusal of newer formats.
- Per-project SQLite database with schema version 16, WAL, foreign keys, migration
  transaction, pre-migration `VACUUM INTO` backup, and integrity check.
- Markdown manuscript tree: book, chapter, optional scene, YAML front matter,
  stable UUIDs, display order, title validation.
- Front matter and file name IDs must match; mismatches are reported and skipped.
- Atomic writes through a temporary file, flush, rename, and directory sync.
- Path containment checks that reject absolute paths, parent segments, and
  symlink escapes.

### Android packaging

- Tauri Android project generated under `src-tauri/gen/android`, with branded
  adaptive launcher icons, package `io.istorya.app`, min SDK 24, target SDK 37,
  and all four Android Rust targets.
- The Rust build task runs from the repository root so `pnpm` resolves the root
  Tauri CLI instead of searching the nested `src-tauri` folder.
- Android stores settings in the app config directory and projects under the app
  data directory; the first launch replaces the desktop default project root.
- A phone-sized layout adds a fixed bottom mode bar, a full-screen manuscript
  drawer with a close control, a compact app bar, and safe-area padding. Reader,
  library, settings, map, and graph surfaces remain usable at 390x844.
- The Android 35 emulator ran under KVM, covering onboarding, app-private
  storage, editing persistence across a restart, wiki, map, graph, reader, and
  hardware back navigation. On 2026-12-26 the headless Docker Android 13 (API 33)
  x86_64 emulator repeated the install, onboarding, app-private storage,
  editing, wiki, map, graph, reader, and settings checks with KVM through the
  `~/projects/docker-android` image.
- A universal debug APK builds as `app-universal-debug.apk`, and a universal
  release APK builds unsigned as `app-universal-release-unsigned.apk`. Split
  release APKs build per ABI; the arm64 APK is about 19 MB. The release owner
  must configure a keystore before publishing; local test copies were signed with
  the Android debug certificate only to verify signing.

### Device synchronization

- `istorya-sync` provides the per-installation CA, host leaf certificate, TLS
  endpoint, pairing tokens, paired-device store, shared-project selection, and
  authenticated project bundle routes.
- The host starts automatically on desktop and exposes pairing status, QR
  payload generation, shared-project editing, and device revocation in Settings.
- Android shows pairing status, QR scanning and paste fallback, remote project
  download, local-project linking, pull and push, sync-all, and per-project
  conflict paths.
- Project state lives in `.istorya/sync.json`. A pull replaces the project
  bundle only after a download succeeds; a push uploads a generated bundle; a
  two-sided change keeps a timestamped conflict copy instead of overwriting.
- Automatic sync runs at Android startup, when connectivity returns, and every
  five minutes. The desktop host is the LAN server and does not stop while a
  window is open.
- A Rust integration test pairs a device, downloads a project, pushes, pulls,
  and verifies that a conflicting remote change creates a separate marked copy.
- Conflict copies carry `.istorya/conflict.json`. The library shows a conflict
  banner and hides marked copies from the normal project list. The review screen
  compares every chapter and scene that exists in both copies, offers local,
  desktop, or manual merge text, writes the local project, stores a resolution
  record, and can remove the conflict copy. Resolution tests cover the merge,
  path containment, and baseline update. The Docker Android emulator showed the
  conflict banner, reviewed a marked copy, selected the desktop text, removed the
  copy, and left a resolution record plus the selected text in the local project.
  Repeated sync with an unresolved conflict now reuses the marked copy; resolving
  a conflict refreshes the remote baseline so the next sync pushes the chosen
  text instead of conflicting again.
- Pairing and sync were exercised on the headless Docker Android 13 (API 33)
  x86_64 emulator through the global `docker-android` setup. Real-payload QR
  camera pairing (bundled ML Kit model, imagefile camera, scanner overlay and
  Cancel), project download, push, pull, conflict creation, conflict review, and
  conflict-copy hiding passed against a real desktop host. No physical Android
  device has run the flow.

### Writing workflow

- Three-panel workspace: binder, writing surface, inspector.
- Chapter and scene creation from the binder.
- Word and character counts, reading-time estimate, session word delta, a persisted session goal with completion state, a progress bar, and a clear action, and save state.
- Autosave after the configured idle interval (default five seconds).
- Recovery checkpoint after 1.5 seconds of idle editing; unsaved drafts are
  listed after a restart and can be restored or discarded.
- Version snapshots on change, throttled to one per minute, plus forced snapshots
  on restore. History list and restore in the inspector.

### Search and indexing (Phase 2)

- Schema version 2 adds `manuscript_docs`, the FTS5 external-content table
  `manuscript_fts`, and insert, update, and delete triggers.
- Version 1 databases migrate with a pre-migration backup, then reindex from the
  Markdown files.
- Opening a project reconciles the index with fingerprints. Saves update one row.
  Creating a document runs a full reconciliation, and removed files drop out.
- Search covers book, chapter, and scene titles and bodies with prefix terms,
  quoted phrases, case-insensitive matching, BM25 ordering, snippets, a
  pre-limit total, an all/book/chapter/scene manuscript filter, and `type:`,
  `title:`, and `body:` operators, including fielded quoted phrases, that
  filter before the result limit.
- Schema version 4 adds `wiki_fts`, a full-text index over entity names, aliases,
  summaries, type names, populated field values, and relationship metadata.
- The workspace search panel queries manuscript and wiki indexes in parallel and
  groups the results. A manuscript hit opens the document; a wiki hit switches to
  the wiki view and opens the entry.
- Search is conventional and local. It has no AI dependency and works while AI
  consent is `Unset` or `Disabled`.

### Wiki and relationships (Phase 2)

- Schema version 3 adds entity templates, field definitions, entity summaries,
  aliases, references, and relationship metadata.
- Fourteen built-in entity types are seeded. The Character type resolves an
  eight-field profile template through the template chain.
- Custom entity types can be created with their own fields or with an inherited
  parent template. Child fields override parent fields by key.
- The type editor renames types, edits descriptions, and adds, updates, or
  deletes field definitions. Field keys are immutable after creation. Deleting a
  field removes its saved values after confirmation.
- Field definitions carry type, section, order, required flag, default value,
  options, and visibility. The entity form blocks saving when a required field
  with no default is empty.
- Entity CRUD stores aliases and typed JSON field values. Empty values remove the
  row; alias and field writes run in one transaction.
- Relationships store both endpoints, kind, optional label and description,
  direction, optional date labels, and visibility. Queries return relationships
  from both ends.
- The desktop command layer exposes type, entity, and relationship operations.
  The browser adapter mirrors them over localStorage and seeds matching type
  names for end-to-end tests.
- The workspace has a Wiki mode with type navigation, entry filtering, a profile
  form, author-only field labels, and relationship creation and listing.
- Entity references link an entry to a manuscript document, URL, note, or
  passage. Document targets are validated against the manuscript index. The
  reference section creates, lists, and removes links.
- Wiki search returns entity hits from names, aliases, summaries, populated field
  values, type names, and relationship metadata. Renames refresh the search rows
  for linked entries inside the same transaction.
- Mention detection scans manuscript names and aliases with word boundaries. A
  unique surface is accepted; a shared surface creates suggested rows for each
  entity. The wiki detail lists mentions with document titles, snippets, status,
  accept and reject actions, and document navigation.
- Mentions are keyed by entity ID and refreshed on project open, document save,
  entity create, and entity rename or alias update. Status survives rebuilds for
  the same offset and entity.
- The inspector inserts Markdown entity links as
  `[label](istorya://entity/<id>)`. Selected editor text becomes the label; the
  link uses the selected wiki entry. A grouped link list shows current entity
  names, types, and occurrence counts, and opens the wiki entry. Identity comes
  from the entity ID, so renaming the entry does not break the link.
- The writing view has Edit and Preview modes. Preview renders basic Markdown
  blocks, emphasis, code, external links, and clickable entity links. Entity links
  open the wiki entry. Control+Shift+P toggles preview, Escape returns to
  editing, and Control+B and Control+I wrap selections in Markdown emphasis, and Control+K inserts the selected entity link.
- Field validation is limited to names, types, visibility values, and JSON shape.
  A validation engine, reveal conditions, inherited field overrides in the
  interface, and entity history remain unimplemented.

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
| `cargo test --workspace` | Pass: 17 unit tests, 63 integration tests, 0 failed |
| `cargo clippy --workspace --all-targets -- -D warnings` | Pass, no warnings |
| `cargo fmt --all -- --check` | Pass |
| `pnpm typecheck` | Pass |
| `pnpm build` | Pass |
| `pnpm test:e2e` | Pass: 77 Playwright tests |

### Map performance ceilings

- Target ceiling: 200 markers, 10 layers, and 40 polygon features per map.
- Debug-build map load stays under 2000 ms in the scale test.
- Snapshot create and restore for the same map stays under 3000 ms.
- Raster and canvas exports cap the longest side at 4096 pixels.
- Visible features and markers render as SVG; hidden layers leave the render tree.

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
- Indexing and search of title and body text, case folding, prefix matches,
  limits with pre-limit totals, punctuation-only queries, incremental
  reconciliation, removal of deleted files, and migration from a version 1
  database with a backup.
- Seeded wiki types and character fields, template inheritance, entity CRUD with
  aliases and typed values, relationships from both ends, and validation of
  names, types, visibility, field keys, and self-relationships.
- Wiki search by name, alias, summary, field value, relationship text, limits,
  rename refresh, and the version 3 to 4 search backfill.
- Entity references to documents, URLs, notes, and passages; document validation;
  delete; and missing-target errors.
- Entity type rename and description edits, field create, update, and delete,
  field key immutability, search refresh after field changes, value removal on
  field delete, and adding the first field to a built-in type without a template.
- Mention detection with name and alias boundaries, ambiguous suggestions,
  status changes, status preservation across reopen, overlapping span handling,
  document edits removing mentions, and entity rename refresh.
- Entity deletion with relationship cleanup and manuscript link removal or
  replacement; document status persistence; field rule validation; inherited
  template fields and child overrides; research-file search.
- Series-scale verification: 40 generated chapters and a 41-document search
  complete in under one second in a debug build on this workstation.
- Reader profiles, per-profile progression, reveal-by-chapter/book, reset, and a
  reader view that hides author-only entities, author-only fields, non-public
  relationships, and hidden entity link IDs; independent profiles are tested.
- Nested reveal conditions (`all`, `any`, `not`, document leaves, manual leaves),
  manual reveal/conceal overrides, audit history, reader-safe search, bookmarks,
  annotations, single/continuous layouts, distraction-free reader mode, and
  reader typography.
- Local AI manager: loopback-only runtime endpoints, Ollama/LM Studio/llama.cpp
  detection and model refresh, manual model registration, task assignments,
  findings with statuses, schedule settings, a project AI index, reusable
  context profiles, reader-safe context assembly, assistant execution against
  an assigned local model, AI continuity and language checks that write findings,
  and a queued background-check runner with cancel/retry, status logging, and
  after-save, after-edits, interval, on-close, and before-export triggers.
- Reader-safe Markdown export and reader autocomplete limited to visible entries. AI requests never modify the manuscript and
  refuse every entry point while consent is not enabled.

Playwright tests cover onboarding, save across reload, recovery restore after a
reload with autosave deferred, chapter and scene creation, reopening an existing
project folder, manuscript search selecting a result, focus mode hiding and
restoring the side panels, panel visibility persisting across reloads, mirrored
panels and editor typography persisting, document status persistence, format
shortcuts, AI consent switching, and
a wiki flow that creates entries, saves profile fields, links them, finds an
entry through unified search, adds a reference, and checks the result after a
reload. A second flow creates a custom type, adds a number field, saves an entry
value, edits the field label, and checks the value after reload. The first flow
also writes a manuscript mention, inserts and reloads a Markdown entity link,
navigates through that link, and checks the wiki backlink after reload. A third
flow renames an entry, updates the stale link label, reloads it, and opens the
entity through the preview link.

## Build status

- SQLite schema: version 16 with the manuscript document index, wiki full-text
  index, mentions, templates, entities, aliases, references, relationships, AI
  jobs, findings, and capability permissions.
- Rust core: builds and tests with Rust 1.100.1 on Linux, using Zig 0.14.1 as the
  C compiler and linker because the workstation has no system `cc`.
- Frontend: builds with Vite 7.
- Tauri shell: `cargo build`, `cargo check`, and `cargo clippy -- -D warnings`
  pass against a portable Ubuntu WebKitGTK sysroot. The debug binary opens an
  `Istorya` window at 1360x860 under X11 when WebKit helper processes are bound to
  their compiled path with `proot`. The reader bookmark, annotation, export, and
  search commands are registered. A release bundle, CI WebKitGTK build, and user
  launch remain unverified.
- Android: JDK 17, SDK 37, and NDK 27.3 are installed under a scratch directory.
  A universal debug APK and an unsigned universal release APK build. The phone
  layout is checked in Chromium at 390x844 with touch; no emulator or physical
  device has run the APK.
- Packaged installers: none. This is not a release.

## Requirements addressed

| Requirement | Status |
|---|---|
| R-1.1, R-1.4 | Partial: offline core, no telemetry, no paid services; distribution not set up |
| R-2.1 to R-2.5 | Partial: records exist; no acceptance pass has been run |
| R-3.1 to R-3.4, R-3.8 | Implemented for Phase 1 scope |
| R-4.1 to R-4.5 | Partial: one profile, workspaces, project library, folder settings, onboarding; native folder picker absent |
| R-6.1 to R-6.13 | Implemented for Phase 2 scope: storage, IDs, transactions, migrations, integrity checks on open and on demand, recovery, and external-change polling every 5 seconds (15 in low resource mode) while visible, plus checks on window focus or on demand. Safe external changes reload automatically; local edits produce a review banner with reload/discard or keep. Wiki and relationships live in SQLite; canon branches support parents, a default, assignment, filtering, inherited parent entries, and child entries overriding inherited names; relationships support dates, JSON reveal conditions, canon branches, and deletion; entry links support keep, remove, or replace on deletion |
| R-6.16, R-6.17 | Implemented: relative paths and format version |
| R-5.4, R-6.18 | Partial: document index, incremental reconciliation, FTS5 queries, lazy editor surfaces, and low-resource behavior; library counts still scan files, indexing is not background-scheduled, and map/image thumbnail caches wait for the visual phase |
| R-6.19 | Implemented: manuscript titles and bodies, wiki names, aliases, summaries, fields, relationships, and readable research/attachment files are searchable, including quoted phrases, manuscript type filters, and `type:`, `title:`, and `body:` operators including fielded quoted phrases |
| R-6.20 | Not applicable yet: no semantic search or embeddings exist |
| R-8.1 to R-8.5 | Implemented for Phase 2 scope: types, inherited templates, field definitions and child overrides, character profiles, aliases, relationships with dates/reveal JSON/canon branches, field editor, required and length/range validation in the core, and field value storage; field history is not exposed |
| R-8.6 | Implemented: entries reference documents, URLs, notes, and passages, with create, list, and delete |
| R-9.1 to R-9.6 | Implemented: canonical entity IDs, aliases, references, name and alias detection, accepted matches and ambiguity suggestions, per-occurrence status, mention refresh on rename, manual Markdown links with ID navigation, stale-label refresh, inline rendering, and deletion with keep/remove/replace link policies that never delete prose |
| R-7.5 | Implemented: word and character counts, reading time, session word delta, persisted session and daily goals, daily/weekly/monthly totals, a day streak, a seven-day list, and a navigable month calendar with per-day detail in the header and inspector, scoped per project, with CSV export; the source/rich choice persists |
| R-7.1 | Implemented: three panels, a wiki mode, focus mode, persisted visibility, resizable widths, mirrored binder/inspector arrangement, named and default layouts, document tabs that persist per project with the last active tab, a source/preview split view, rendered Markdown tables in preview, and editable rich-mode table cells with row and column insertion and selected row or column deletion |
| R-7.6 | Implemented: distraction-free focus mode with a Control+Shift+F shortcut, optional typewriter scrolling, and active-paragraph highlighting in source and rich modes |
| R-7.2, R-7.3, R-7.4, R-7.7, R-7.9 | Implemented for Phase 2 scope: resizable/hidden/mirrored panels, named and default layouts, tabs, split views, rich/source editing, books, chapters, scenes, arbitrary document statuses persisted in front matter, editor font/size/line-height/background preferences persisted locally, and a stable document ID plus version-snapshot architecture for future manuscript branches |
| R-7.8 | Implemented: read-only version preview, added/removed line view, and restore |
| R-10.1 to R-10.9 | Partial: reader profiles, per-profile progression, reveal/reset, nested JSON conditions, manual overrides with audit history, central reader filtering, reader-safe search, filtered autocomplete, reader-safe Markdown export, and hidden link-ID stripping are implemented; plugin/cache/map filtering and a complete repository-wide viewer parameter are absent |
| R-10.10, R-10.11 | Partial: spoiler audit lists manual reveal/conceal/revert actions; core and Playwright leak tests cover reader views, search, hidden fields/links, and independent profiles; a full surface-by-surface leak matrix is absent |
| R-11.1 to R-11.4 | Partial: Reader Mode supports profiles, progression, filtered wiki/navigation/search, bookmarks, annotations, single and continuous layouts, distraction-free mode, typography, and author overrides with audit; graphs and reader exports remain |
| R-14.1 to R-14.15 | Implemented for the current feature set: consent/refusal, loopback-only runtime detection, model discovery/registration, task assignments, findings, schedule settings and triggers, incremental project AI index, context profiles, reader-safe context assembly, local assistant execution, continuity/language checks, queued jobs with cancel/retry, granular capability permissions, and the Security Dashboard |
| R-14.16 | Implemented: six task-specific evaluation fixtures with required/forbidden-term scoring, plus fake-runtime tests for context isolation, response parsing, jobs, and manuscript non-modification |
| R-7.10, R-7.11 | Partial: browser spellcheck remains available; an AI continuity check creates Findings, and no AI path edits the manuscript. Dedicated grammar/punctuation checks and an explicit AI-edit approval workflow remain |
| R-19.2 | Partial: manual project backup from the inspector; automatic schedules, retention, and restore UI are absent |
| R-16.1 | Partial: exports the current project as one combined Markdown file, imports Markdown, HTML, DOCX, and EPUB files as chapters, exports the whole project as DOCX, EPUB, standalone HTML, or combined Markdown, and prints through the system PDF dialog; richer import is absent |
| R-20.1, R-20.2 | Partial: keyboard focus, labels, contrast, reduced motion, keyboard tab navigation, ArrowDown into search results, and a shortcut help dialog; Save, Preview, Focus, Bold, Italic, and entity-link shortcuts are configurable in source and rich modes |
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
- The search indexes store manuscript and wiki text inside that project's SQLite
  database. They are per project, never uploaded, and search runs no AI or
  network call. FTS query tokens are split on punctuation and quoted so user
  input cannot inject MATCH operators.
- Wiki writes are parameterised and transactional. Reader Mode now filters
  entities, fields, relationships, references, link IDs, search, export, and
  assistant context through the central spoiler engine. Author-facing views still
  show all metadata by design.
- The three external security resources from R-22.1 were not installed or
  executed. Their availability, instructions, and safety must be verified before
  use. No third-party skill was run.
- No security audit has been performed. The threat model is a plan.

## Limitations

1. The Tauri debug shell opens a window, but only with a portable sysroot and a
   `proot` helper-path bind. A normal packaged launch, release bundle, and CI
   build remain unverified.
2. Android packaging and a phone-sized layout exist. QR pairing and local sync
   are implemented, covered by a Rust integration test, and passed a software-
   emulated Android 30 run for pairing, download, push, pull, and conflicts. No
   physical device has run them, and camera scanning is untested. Conflict handling preserves both project bundles; the
   paragraph-level comparison and merge screen, and manual transfer packages,
   remain unimplemented.
3. Folder paths are typed. The native directory picker is not wired.
4. There is no single-instance or project lock. Two app instances can open the
   same project and race.
5. External file changes are not watched. Edits made outside Istorya appear in
   search only after the project is reopened.
6. The library scan reads every Markdown file to compute word counts. Reindexing
   on open also reads every document; the index is not used for library counts
   or lazy loading yet.
7. Search covers manuscript text and wiki entries and relationships. Research
   notes, maps, and attachments are not part
   of this slice.
8. Version snapshots contain the document body. Front matter is recorded in the
   database row and the document header is rewritten on restore.
9. The browser adapter is a test harness with localStorage persistence. Its
   search scans in memory and does not use FTS. It does not touch disk and is not
   a second product.
10. Low resource mode reduces search result limits, doubles the search debounce,
    and disables interface transitions. Deferred indexing and background work
    still wait for an indexing scheduler.
11. There are no crash diagnostics logs or a copyable report screen.
12. Field rule length/range validation and required fields run in the core. Field
    history is not exposed; child template overrides replace the inherited field
    definition while preserving the parent.
13. Focus mode hides the side panels for the current session. Binder and inspector
    visibility, widths, mirrored arrangement, named layouts, and the default
    layout persist in local storage. Typewriter scrolling and focus highlighting
    are implemented.
14. Manual links are Markdown text using `istorya://entity/<id>`. Source mode
    remains a textarea; rich mode renders paragraphs, headings, lists, quotes,
    and code as editable blocks, and Preview renders clickable links. The
    inspector provides the grouped link list, stale-label refresh, navigation,
    and keep/remove/replace deletion policies.
15. Mention offsets use byte positions over lowercased content. Rare Unicode
    case-folding changes can produce an empty surface; the entity and offsets
    still identify the row.

## Next milestone

Continue Phase 2. The document index, unified search, wiki model, references,
field editor, mention index, manual links, and preview are done. ADR 0006 records
the Markdown-first rich-text design, and the staged surface now edits paragraphs,
headings, lists, quotes, code, inline emphasis, and entity links. Android
synchronization and QR pairing are implemented at the bundle level and passed an
emulator pass; a physical-device check and paragraph-level conflict diff remain
before the phase can close. Research, map, and attachment results must join the search index before
unified search can be called complete. External-change reconciliation stays
serialized with the same save path that updates the indexes.

## New proposals recorded

The registry gained entries for fuzzing and property tests (FI-053), performance
budgets without telemetry (FI-056), large-project virtualization (FI-047), and
Android quick capture (FI-049), among others. None are authorized for
implementation.
