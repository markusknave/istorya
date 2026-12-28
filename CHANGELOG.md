# Changelog

All notable changes to Istorya are recorded here. The format follows Keep a
Changelog. Versions follow semantic versioning once releases begin.

## [Unreleased]

## [0.1.0] - 2026-12-28

### Added

- Local device synchronization: a desktop TLS host with a per-installation CA,
  QR pairing, paired-device revocation, and selected shared projects.
- Approval-gated import structure proposals that split chapters and scenes,
  extract notes and front-matter metadata into a separate Import Notes chapter,
  and optionally refine the proposal with a local AI extraction model.
- Map layer controls for opacity, locking, ordering, duplication, blend modes,
  and layer groups with group show/hide controls, with canvas and exported maps
  honoring layer opacity and blend modes.
- Map export options for output width, transparent PNG/SVG, grid and distance
  bar toggles, legends, layer selection, and PDF page layout; snapshot comparison
  against the current map; single-layer restore from snapshots; and creating or
  linking a wiki entity from a marker.
- Map hex grids, terrain presets and grass, water, hatch, and dot terrain
  textures, pressure-aware feature strokes with stylus pressure capture and a
  pressure control, map templates for blank, regional, city, and dungeon maps
  with seeded layers and grid defaults, and feature colors applied when drawing
  new features.
- Project asset attribution records for title, author, source URL, license, and
  notes, with add, update, list, and delete controls in the workspace.
 - Backup preview comparison and restore into a new folder, plus scheduled
   safety backups before export and import when backup scheduling is enabled.
- Encrypted scheduled automatic backups using a per-installation backup key,
  with key reveal in the workspace and owner-only key file permissions.
- Paragraph-level conflict comparisons and paragraph merge builder in conflict
  review.
- Local-only diagnostics report in Settings with copy and GitHub issue actions.
- Channel-aware desktop updater with stable, beta, and development channels,
  signed update verification, and explicit confirmation before download or
  installation.
- Tag-driven desktop release workflow that builds signed bundles for Windows,
  Linux, and macOS, publishes them to GitHub Releases, and updates rolling
  channel manifests.
- Security hardening: single-use updater confirmation tokens bound to the
  persisted channel and checked version, backend lock state gating project,
  client sync, settings mutation, portable import, backup key reveal, sync host
  control, and updater IPC commands; automatic background and idle lock; locked
  settings credential redaction; pre-publish manifest signature and version
  verification; owner-only backup key creation mode; 12-character minimum for
  encrypted transfer passphrases; canonical restore destination checks; actual
  copied archive byte and compression-ratio caps; symlink exclusion in project
  walks and exports; bounded AI runtime responses and endpoint validation;
  constant-time sync token comparison; app-lock attempt throttling; streamed
  sync request bodies with a 512 MiB cap; and disabled Android backup.
- Release artifact validation script for APK hashes, signatures, ABI coverage,
  and the Windows executable, plus automated light and dark theme contrast and
  150% text scaling checks.
- Playwright frontend coverage collection with `monocart-reporter`, CI artifact
  upload, and enforced statement, line, branch, and function thresholds.
- Project export scope selector for whole project, current book, or current
  chapter across Markdown, DOCX, EPUB, HTML, PDF, and print output.
- Password-protected portable transfer packages and manual full backups with
  ZIP AES-256 encryption, entry count limits, size limits, wrong-password
  rejection, and encrypted backup preview and restore.
- App lock with Argon2 password hashing in an app-private file, unlock gate at
  startup and manual lock, and enable, change, disable, and lock-now controls in
  Settings.
- Spoiler audit report includes entity summaries, map markers, features,
  reader-export decisions, and AI-output decisions; AI language checks enforce
  the writing, grammar, and punctuation capabilities.
- Progression-impact preview reports subjects whose chapter reveal conditions
  move earlier or later under a proposed chapter order.
- Spoiler matrix and reader HTML flow verify hidden summaries stay out of reader
  view, export, AI context, and reader HTML export.
- Offline language check in Settings scans the manuscript for repeated words,
  missing or extra spaces, bracket spacing, and punctuation issues without
  loading an AI model.
- Book export options for title page, table of contents, chapter numbering,
  running header, footer, custom front matter, front matter templates, and
  layout templates for manuscript, trade 6 x 9, print bleed, and large print
  across EPUB, DOCX, and PDF exports, plus PDF page sizes and optional print
  bleed.
- CI audits frontend and Rust dependencies, collects Rust coverage with
  `cargo llvm-cov`, runs Tauri shell format and clippy checks, and reports
  desktop shell checks on Linux, Windows, and macOS.
- Fifty-chapter performance baseline test measuring chapter writing, project
  open, chapter read, text search, and wiki query timings.
- Upgraded `zip` to 9.x and `serde_json` to 1.0.157 to resolve the advisories
  reported by `cargo audit`.
- Android pairing and sync surface with QR scanning, paste fallback, remote
  project download, local-project linking, pull/push, sync-all, automatic sync
  on launch and reconnect, and timestamped conflict copies.
- Project sync manifests in `.istorya/sync.json`, project bundle exchange, and a
  Rust integration test covering pair, download, push, pull, and conflict.
- Conflict review: marked conflict copies appear in the library, chapters and
  scenes compare side by side, local, desktop, or merged text is saved, a
  resolution record is written, and the conflict copy can be removed.
- Offline Android QR scanner: bundled ML Kit barcode model, all-format scan
  request, custom scanner overlay with Cancel, and a `Promise.withResolvers`
  polyfill for older Android WebViews. The real desktop pairing payload scans
  without a Play Services model download.
- Repeated sync reuses an existing conflict copy for the same remote revision,
  resolving a conflict refreshes the sync baseline, and conflict copy paths keep
  the listed projects-root form so they are hidden from the normal library.
- Release Android builds keep ML Kit component registrar constructors so the
  bundled QR scanner works after R8 minification.
- Desktop pairing QR codes render as crisp SVG with a full quiet zone at a
  larger size, improving scanning reliability on high-DPI and scaled displays.
- Desktop sync host prefers Wi-Fi and Ethernet over VPN, ZeroTier, WSL, and
  other virtual adapters when choosing its pairing address. The pairing form
  also lets you edit the advertised address, and the host certificate includes
  every local IPv4 address so an override still verifies.
- Desktop sync shares all projects by default. Scanning the pairing QR code
  downloads every desktop project, publishes local Android projects to the
  desktop, and triggers automatic sync at launch, on focus, on reconnect, on
  project close, and every five minutes. The host reuses its port across
  restarts when available so existing pairings keep working.
- Syncing an Android update into a desktop project closes the project database
  before moving the folder aside. This fixes the Windows `Access is denied`
  error when a push replaced a project, and failed replacements clean up their
  staging folder.
- Global headless Android testing through the Docker `docker-android` image at
  `~/projects/docker-android`, with the `android-emulator` helper and camera
  image support.
- Nested spoiler reveal conditions for entities and fields, manual reveal and
  conceal overrides per reader profile, and an audit trail.
- Reader-safe search, bookmarks, annotations, single/continuous layouts,
  distraction-free reading, and reader typography.
- Local assistant execution with reader-safe context assembly, findings, and
  assignments. AI output is advisory and cannot modify the manuscript.
- AI continuity check that records a finding from the local model response.
- AI language check, incremental project AI index with rebuild/status, and reusable persistent
  context profiles applied to assistant prompts.
- Queued AI background checks with processing, cancel, retry, stored outcomes,
  and manual/after-save/after-edits/interval/on-close/before-export triggers.
- Reader-safe Markdown export and autocomplete restricted to visible entries.
- Granular AI capability permissions in the Security Dashboard and six
  task-specific evaluation fixtures with term-based scoring.
- Background job startup on a worker thread with UI polling.
- Android packaging through a committed Tauri Android project, branded adaptive
  launcher icons, app-private settings and project storage, and Rust targets for
  all four Android ABIs.
- A dedicated phone layout with a fixed bottom mode bar, a full-screen manuscript
  drawer, compact app bar, and safe-area padding. Tablets keep the wider layout.
- `pnpm android:dev`, `android:build`, and `android:build:debug` scripts, plus a
  universal debug APK and an unsigned universal release APK.
- Android system bar insets applied to the WebView, a phone layout for wiki,
  map, graph, and editor controls, and hardware back navigation through the
  library, workspace, manuscript drawer, and tabs.
- The Tauri shell builds and opens a window; reader bookmark, annotation,
  export, and search commands are registered.
- Relationship graph with author and reader-filtered nodes and edges, seven
  presets, automatic, freeform, hierarchical, circular, and timeline layouts,
  circle or card nodes, type colors, entity filters, and wiki navigation.
- Graph edge editing updates relationship kind, label, and direction in the
  wiki; new relationships can be created between selected nodes, deletion
  requires confirmation, and reader graphs stay read-only.
- Map documents with grid rendering, linked and unlinked markers, dragging,
  visibility editing, confirmed deletion, and reader-filtered markers.
- Map export to SVG, PNG, JPEG, and PDF using the visible reader or author map.
- Map background image import up to 20 MB, stored under project assets, with
  clear controls and inclusion in exports.
- Marker visibility controls now include chapter-based progression reveals for
  reader maps.
- Map layers can be created, renamed, hidden, deleted, and assigned to markers;
  hidden layers drop their markers from author canvas and reader maps.
- Maps can be created under a parent map, and parent and child links navigate
  between them.
- Named map snapshots save layers, features, and markers; restore replaces the
  current map contents after confirmation.
- Map terrain, river, and road drawing tools with layer assignment, colors,
  labels, reader filtering, and export rendering.
- Map continuity checks warn about manuscript places with no map marker,
  non-place marker links, and label mismatches without requiring AI.
- Map undo and redo cover marker, feature, layer, background, grid, and
  snapshot restore edits with a 30-step author history.
- Map grid size, visibility, scale, and unit settings drive a scale bar on the
  canvas and in every export format.
- A combined spoiler matrix test over reading view, search, export, AI context,
  audit, and manual overrides.
- Local AI manager: loopback-only runtime endpoints, Ollama/LM Studio/llama.cpp
  detection, model discovery and registration, task assignments, findings with
  statuses, and schedule settings. AI refuses every entry point when consent is
  not enabled.
- Reader Mode foundation: independent reader profiles, per-profile chapter/book
  progression, reveal/reset controls, and a filtered reading view. Author-only
  entities, author-only fields, non-public relationships, and hidden entity link
  IDs are removed before the reader interface receives them.
- Canon branch inheritance in the entity list: child branches show parent
  entries, and a child entry with the same name overrides the parent.
- Relationship start/end dates and JSON reveal conditions in the relationship
  form and list.
- Safe entity deletion with keep, remove, or replace policies for manuscript
  entity links. Removing converts links to plain labels; replacing retargets the
  link and label; prose is never deleted.
- Document statuses stored in YAML front matter and editable from the inspector,
  with remembered custom values.
- Weekly writing totals beside daily, monthly, streak, and session/daily goal
  progress.
- Mirrored binder/inspector panel arrangement, saved layouts, a chosen default
  layout, and reset.
- Editor typography settings for font, size, line height, and background.
- Inherited entity templates with child field overrides, a parent-template
  selector, and core validation for required fields and length/range limits.
- External-change review: safe changes reload automatically; local edits show a
  banner with reload/discard or keep actions.
- Search over readable files in `research`, `assets`, and `attachments`.
- Series-scale integration test covering 40 generated chapters and search.
- Rust core crate with project manifest, Markdown manuscript storage, UUID
  front matter, atomic writes, path containment, and integrity reporting.
- SQLite schema with migrations, pre-migration backups, WAL, foreign keys, and
  schema version refusal for newer projects. Schema version 2 adds the manuscript
  index, version 3 adds the wiki model, version 4 adds wiki search, and version 5
  adds entity mentions.
- Autosave, recovery journal with restore and discard, and throttled version
  snapshots with history and restore.
- Session word delta and an optional persisted session word goal with completion state, a progress bar, and a clear action in the editor
  metadata alongside counts and reading time.
- Schema v2 document index with `manuscript_docs`, an FTS5 external-content table,
  and triggers. Version 1 projects migrate with a backup and reindex.
- Schema v3 entity templates, field definitions, aliases, references, and
  relationship metadata. Version 2 projects migrate with a backup.
- Schema v4 wiki full-text index with a backfill for existing entities. Entity,
  alias, field, and relationship changes refresh rows transactionally.
- Fourteen seeded wiki entity types and an eight-field Character profile
  template, including author-only secrets and notes.
- Type editor for renaming entity types and adding, updating, or deleting field
  definitions. Fields carry type, section, order, required flag, default value,
  options, and visibility. Field keys are immutable; deleting a field removes its
  values after confirmation.
- Entity form enforcement for required fields that have no default.
- Unified project search across manuscripts and wiki entries, with grouped
  results and navigation into the selected source.
- Wiki search over names, aliases, summaries, populated field values, type names,
  and relationship metadata.
- Entity references to manuscript documents, URLs, notes, and passages, with
  document validation, listing, and removal.
- Schema v5 entity mention detection over indexed manuscript text. Unique name
  and alias matches are accepted; shared surfaces create suggested rows. Status
  changes, status preservation across reopen, document navigation, and mention
  refresh after document edits or entity renames are implemented.
- Inspector controls for manual Markdown entity links. Selected editor text
  becomes the label, the link uses `istorya://entity/<id>`, and a grouped link
  list shows entity names, types, and counts with navigation into the wiki.
- Stale link labels after an entity rename are marked in the inspector and can be
  rewritten to the current name without touching surrounding prose.
- Edit and Preview modes in the writing view. Preview renders headings, lists,
  quotes, code, emphasis, external links, and clickable entity links that open
  the wiki entry. Control+Shift+P toggles preview, Escape returns to editing, and
  Control+B and Control+I wrap selections in Markdown emphasis, and Control+K inserts the selected entity link.
- Focus mode hides the binder and inspector, exits with Escape, and toggles with
  Control+Shift+F.
- Binder and inspector visibility toggles persist in local storage across reloads,
  with a Reset control that restores both.
- Entity type, entity, and relationship commands in the Rust core and Tauri
  layer. Custom types can inherit template fields; aliases and field values are
  stored transactionally.
- Wiki mode in the workspace with type navigation, entry filtering, profile
  forms, author-only labels, and relationship creation and listing.
- Browser-adapter parity for wiki types and entries so the interface runs without
  the desktop shell and the end-to-end tests cover the same flow.
- Incremental index reconciliation on project open, single-document updates on
  save, full reconciliation on document creation, and stale row removal.
- Manuscript search across titles and bodies with prefix terms, case-insensitive
  matching, BM25 ordering, snippets, and a pre-limit result total.
- Binder search mode that opens the selected result.
- Settings store with theme, project folder, autosave interval, low-resource
  flag, reduced motion, and AI consent.
- Central AI consent gate that denies every capability unless explicitly enabled,
  with tests proving zero runtime initialisation when off.
- Tauri 2 shell commands for settings, projects, documents, recovery, versions,
  chapters, scenes, wiki types, type fields, entities, relationships, wiki
  search, entity references, and mention listing and status changes.
- React interface: first-run wizard, project library with open-by-folder,
  three-panel workspace, wiki mode, settings, recovery banner, and version
  history.
- Playwright end-to-end tests for onboarding, saving, recovery, chapter and scene
  creation, reopening a project, AI consent, and a wiki flow that covers profile
  fields, relationships, unified search, references, and a reload check, plus
  custom type creation and field editing.
- Markdown block parser and serializer with byte-for-byte round-trip tests, a preview projection that keeps tables and raw HTML read-only, and an optional rich-text mode for editable paragraphs and headings with inline emphasis, entity links, focused-block saving, a rich formatting toolbar, editable quotes, list items, and code blocks, list item insertion and removal serialized back to Markdown, CRLF preservation for edited blocks, stable escaped Markdown characters in rich-text edits, Ctrl+B and Ctrl+I in rich mode, inline code that contains backticks, ordered-list start numbers, escaped block markers in rich-text paragraphs, and heading levels four to six.
- Resizable binder and inspector panels with drag, keyboard arrows, double-click reset, and persisted widths.
- Daily writing statistics with today's net saved words, the current-month total, and a consecutive-day streak, shown in the editor header and inspector with a seven-day list, navigable month calendar, selectable day detail, CSV history export, named panel layouts stored locally per project, closeable document tabs that reopen with the last active tab and support keyboard navigation, and a live source/preview split view; daily word goals with progress and clearing, a remembered source or rich editor choice, optional typewriter scrolling in source and rich modes, active-block highlighting in focus mode, and current-paragraph highlighting in source mode.
- Quoted phrase search in manuscript and wiki indexes while keeping prefix terms and punctuation-safe MATCH construction.
- Read-only version previews with added and removed line highlighting before restoring an older document body.
- Manuscript search filtering by books, chapters, and scenes, plus `type:`, `title:`, and `body:` query operators, including fielded quoted phrases.
- ArrowDown from the project search box moves focus to the first result, a keyboard shortcut help dialog lists the current bindings, low resource mode reduces search work and disables transitions, projects can run an on-demand integrity check, an explicit Save button mirrors Ctrl+S, the manuscript exports as one Markdown file, one or more Markdown, HTML, DOCX, or EPUB files import as new chapters, the whole project exports as DOCX, EPUB, HTML, or combined Markdown, and Print / PDF opens the system print dialog from preview.
- Markdown tables render in preview, and rich mode edits table cells, adds rows and columns, deletes the selected row or column, and preserves the separator row.
- External-change polling for the visible document, plus checks on window focus and through Reload from disk.
- Canon branch creation, default-branch selection, wiki entity and relationship assignment, an entity canon filter, relationship deletion, and optional branch parents, persisted in the project database.
- Manual project backup from the inspector; the browser adapter downloads a JSON snapshot.
- Wiki entry deletion with a warning; relationships and references are removed, while manuscript text and unresolved wiki links are preserved.
- Project documentation: requirements index and SRS, architecture and data format
  specifications, five ADRs, roadmap, MVP checklist, post-MVP roadmap, future
  implementation registry, threat model, AI, spoiler, and plugin specifications,
  testing strategy, progress record, guides, release checklist.
- Apache-2.0 license and third-party notice.
- CI workflow for core tests and lint, frontend tests, and desktop shell checks on
  three operating systems.

### Fixed

- Map feature drawing captures stylus and touch pressure from `pointerdown`
  instead of click event pressure, and line features have a wider invisible hit
  stroke for touch selection.

### Known limits

- Packaged desktop installers still need per-OS validation during the release
  candidate pass.
- Physical Android QR pairing and automatic sync were verified on one device;
  the remaining device matrix is listed in `docs/testing/MANUAL_QA_CHECKLIST.md`.
- Conflict review supports paragraph-level comparison and a paragraph merge
  builder; structural conflicts and one-sided document changes remain manual.
- Manual encrypted transfer packages and encrypted backups are implemented;
  plugins and project encryption are not implemented.
- The search index is rebuilt from Markdown when a project opens. External file
  edits are picked up through polling or on reopen.

[Unreleased]: https://github.com/markusknave/istorya/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/markusknave/istorya/releases/tag/v0.1.0
