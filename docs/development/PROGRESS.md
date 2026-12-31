# Development progress

Last updated: 2026-12-31.

This record reflects the repository at the current commit. The owner sign-off
checklist remains unsigned in `docs/roadmap/MVP_ACCEPTANCE_CHECKLIST.md`.

## Milestone status

| Phase | Status | Evidence |
|---|---|---|
| 1. Core foundation | Implementation complete; exit checklist open | Core and shell build, tests and CI pass; Linux, Windows, and macOS desktop shell checks pass; Android debug/release builds exist; sync, backup, and local diagnostics foundations exist. Remaining Phase 1 scope: multiple workspace folders, native folder picker, and project locking. |
| 2. Writing and knowledge | Implemented and tested | Schema v22, editor, rich mode, layouts, statistics, canon, versions, external-change review, search, wiki, templates, mentions, links, deletion policies |
| 3. Story intelligence and spoiler protection | Implemented and tested | Reader profiles, progression, nested reveal conditions, manual overrides and audit log, reader-safe search and exports, bookmarks, annotations, reader-filtered graph/map, local AI manager, permissions, evaluations, spoiler matrix tests, progression-impact preview, offline language scanner |
| 4. Visual worldbuilding | Implemented and verified | Seven graph presets and five layouts, maps with markers, layers, groups, blend modes, terrain presets and textures, pressure-aware strokes, square and hex grids, templates, attribution records, snapshots with compare and layer restore, continuity checks, rich exports, reader filtering, undo/redo; Android 13 tablet emulator verifies touch map creation and stylus pressure |
| 5. Portability and customization | Implemented and tested; post-MVP plugin execution deferred | Desktop sync, conflict review, encrypted portable packages and backups, scheduled encryption key, app lock, archive retention, import for nine formats, approval-gated import proposals, book templates and PDF layout options |
| 6. Stabilization and release | `v0.1.0` published; final manual checks and owner sign-off open | CI runs Rust and Tauri checks, audits, Playwright coverage thresholds, and artifact validation; tag release workflow packages desktop bundles and channel manifests; `v0.1.0` assets and signed `updater-stable` manifest are public; updater channel selection and confirmation are tested; focused and broad security reviews completed; manual updater verification, target-hardware performance, manual accessibility, ARTEX evidence, and owner sign-off remain |

## Implemented now

### Storage and editing

- Per-project schema version 22 with WAL, foreign keys, migrations, pre-migration
  `VACUUM INTO` backups, integrity checks, atomic writes, and path containment.
- Markdown manuscript tree with books, chapters, scenes, stable UUIDs, front
  matter, external-change reconciliation, autosave, crash recovery, version
  history, and document statuses.
- Three-panel workspace, resizable/mirrored/hidden panels, named/default layouts,
  tabs, split views, source and rich text modes, focus mode, typewriter
  scrolling, typography controls, word/character counts, goals, streaks, writing
  history, and a writing calendar.
- Unified search across manuscript, wiki, relationships, research, and
  attachments.

### Wiki and worldbuilding

- Seeded and custom entity types, inherited templates, field definitions and
  validation, aliases, profiles, relationships with dates/reveal conditions/canon
  branches, references, mention detection with suggestions, manual Markdown
  entity links, stale-label refresh, and safe deletion policies.
- Relationship graph with seven presets (relationship map, family tree, faction,
  geography, events, timeline, knowledge graph), five layouts (force, circle,
  hierarchy, timeline, freeform), type filters, type colors, node selection,
  edge editing, wiki navigation, and reader-filtered graphs.
- Maps with parent/child relationships, markers linked to wiki entities and
  progression-based visibility, layers, terrain/river/road features with terrain
  presets, textures, pressure-aware strokes, map templates with seeded layers
  and grid defaults, square and hex grid settings with scale/unit, blend modes,
  layer groups with group show/hide controls, asset attribution records per
  project asset, background image
  import,
  snapshot create/compare/restore/delete with single-layer restore, continuity
  warnings, reader-filtered view, undo/redo, and SVG, PNG, JPEG, and PDF export.
- Chapter-based progression marker visibility and reader preview for maps.
- Map scale test covers 200 markers, 10 layers, 40 features, snapshot restore,
  and reader-filtered output within the documented ceilings.
- Map layers support visibility, opacity, locking, ordering, duplication,
  blend modes, and group labels; locked layers block marker dragging, and
  duplicated layers copy their features and markers.
- Map export options control output width, transparent PNG/SVG background, grid
  and distance bar visibility, PNG/PDF legend, layer selection, and PDF page
  layout. Map snapshots can be compared with the current map before restore, and
  markers can create and link a new wiki entity or unlink their entity.

### Reader, spoiler protection, and AI

- Independent reader profiles, per-profile chapter progression, nested
  `all`/`any`/`not` reveal conditions, manual reveal/conceal overrides with audit
  history, central reader filtering for entities, fields, references,
  relationships, link IDs, search, graph, map, assistant context, and exports.
- Reader layouts, distraction-free reading, typography, bookmarks, annotations,
  reader search, Markdown export, and spoiler-filtered HTML, EPUB, and PDF
  exports with companion appendices.
- Local AI manager: explicit consent gate, loopback-only Ollama/LM Studio/llama.cpp
  detection and registration, task assignments, findings center, permissions and
  Security Dashboard, project AI index, context profiles, advisory assistant,
  continuity/language checks, background jobs with cancel/retry, schedule modes,
  and six evaluation fixtures.
- Spoiler matrix tests cover view, search, export, context, audit, overrides, and
  independent profiles. The spoiler audit report includes map markers and
  features as well as entities, fields, references, and relationships. Language
  checks enforce the writing, grammar, and punctuation capabilities.
- The spoiler audit report includes entity summary decisions, and the spoiler
  matrix plus reader Playwright flow verify hidden summaries stay out of reader
  view, Markdown export, AI context, and reader HTML export.
- The spoiler audit report includes explicit reader-export and AI-output
  decisions, and `progression_impact_preview` reports subjects whose chapter
  reveal conditions move earlier or later under a proposed chapter order.
- The offline language check scans manuscript documents for repeated words,
  spacing before punctuation, missing spaces after punctuation, repeated
  punctuation, repeated spaces, and bracket spacing without loading an AI
  runtime or requiring AI consent. Source and rich editors enable browser
  spellcheck.

### Portability, backups, and sync

- Import of Markdown, HTML, DOCX, EPUB, ODT, RTF, TXT, and PDF files with an
  approval-gated structure proposal that splits chapters and scenes, extracts
  notes and front-matter metadata into a separate Import Notes chapter, and can
  be refined by the local AI extraction assistant when AI is enabled;
  project exports to Markdown, DOCX, EPUB, HTML, PDF, and print/PDF with
  whole-project, current-book, or current-chapter scope; CSV history export;
  portable `.istorya.zip` package export/import with optional ZIP AES-256
  password protection, entry count cap, uncompressed size cap, and path
  containment. EPUB, DOCX, and PDF exports
  support an optional title page, table of contents, chapter numbering, running
  header, footer, custom front matter, front matter templates, and book layout
  templates for manuscript, trade 6 x 9, print bleed, and large print A5; PDF
  replaces `{page}` and `{pages}`
  placeholders and supports Letter, A4, A5, and 6 x 9 page sizes with optional
  print bleed and TrimBox metadata. Full backups support optional ZIP AES-256
  password encryption for manual save, preview, and restore into a new folder.
  Scheduled automatic backups can use a per-installation random backup key stored
  beside app settings with owner-only permissions; the workspace can reveal the
  key for manual restore.
- Backup policy per project with scheduled full backup interval, retention
  cleanup, manual full backup, database backup, last-backup timestamp, full
  backup preview comparison (chapters, scenes, words, entities, maps), and
  restore into a separate folder without overwriting the current project.
  Export and import run a safety full backup when schedule backup is enabled.
- Archive for deleted wiki and map items with configurable retention (default
  60 days), list, restore, and permanent delete.
- Android/desktop sync: TLS host with per-installation CA, QR pairing and paste
  fallback, bundled offline ML Kit QR scanning, all-project sharing by default
  with explicit subset selection, paired-device revocation, host address
  override, persistent host port, automatic sync at launch/focus/reconnect/close
  and every five minutes, download of desktop-only stories, publication of local
  Android stories, push/pull, and pre-sync backup.
- Conflict copies for two-sided changes, conflict review with side-by-side
  document comparison, paragraph-level difference list and paragraph merge
  builder, local/desktop/manual merge, resolution records, conflict copy removal,
  and baseline refresh. Duplicate sync reuses an existing conflict copy.
- Windows sync fix: project replacement closes the SQLite connection before
  renaming a project folder and cleans up failed staging folders.

### Android packaging

- Tauri Android project with package `io.istorya.app`, min SDK 24, target SDK 37,
  adaptive launcher icons, phone layout, bottom mode bar, manuscript drawer, and
  safe-area handling.
- Bundled ML Kit barcode scanner with all supported formats, scanner overlay and
  Cancel, `Promise.withResolvers` WebView polyfill, and R8 keep rules for ML Kit
  component registrars.
- Debug and signed test-release APKs build for universal and per-ABI targets.
- Headless Docker Android 13 (API 33) emulator passes onboarding, editing, wiki,
  map, graph, reader, settings, QR scanner, conflict, and sync checks. Physical
  Android testing on 2026-12-26 passed real QR camera pairing and automatic map
  sync through the Windows desktop host.
- Headless Docker Android 13 (API 33) tablet profile at 1600 x 2560 and 240 dpi
  passes touch onboarding, City map template creation, and touch-drawn river
  features with pointer pressure captured from `pointerdown`.

### Verification and CI

- CI runs `cargo fmt --check`, clippy, workspace tests, Rust coverage output via
  `cargo llvm-cov` with an 80% global line gate and critical-file thresholds,
  frontend dependency audit, typecheck/build, 94 Playwright tests with frontend
  coverage thresholds, and desktop shell format and clippy checks on Ubuntu,
  Windows, and macOS.
- Settings includes a local-only diagnostic report with copy and manual GitHub
  issue actions.
- Dedicated tests cover spoiler matrix, AI manager/opt-out, reader, canon, maps,
  map scale, graphs, search, mentions, archive, backups including encrypted
  backups, portable packages including encrypted packages, and sync
  pair/download/push/pull/conflict/auto-sync.
- `pnpm release:validate` verifies APK signatures, hashes, universal ABI
  coverage, arm64-only packaging, and the Windows executable when present.
- Coverage gates enforce 80% Rust lines globally plus critical-file thresholds
  in `scripts/check-rust-coverage.mjs`, and stricter frontend file thresholds
  for reader export, offline language checks, and PDF layout.
- Focused security review of the updater/release pipeline and encrypted
  backup/portable code found no critical or high findings; fixes landed for
  updater confirmation tokens and persisted-channel binding, pre-publish
  signature/version verification, backup key creation mode, encrypted
  passphrase minimum length, and restore path canonicalization.
- Broader security review of app lock, LAN sync, archive import, AI runtimes,
  project walks, and IPC boundaries found four high and five medium issues.
  Fixes cover actual copied archive byte and compression-ratio caps, symlink
  skipping in project walks and exports, backend lock guards for imports, backup
  keys, sync host controls, and locked settings redaction, automatic background
  and idle lock, bounded AI responses and endpoint validation, and disabled
  Android backup. Low-priority follow-ups landed: constant-time sync token
  comparison, five-attempt app-lock throttling, and streamed sync request
  bodies capped at 512 MiB without buffering in memory.
- The Playwright accessibility spec verifies light and dark theme token contrast
  at or above 4.5:1 for body, muted, panel, accent, success, warning, and error
  text.
- The accessibility spec also verifies the workspace remains usable with no
  horizontal document overflow at 150% root text scaling, drives onboarding,
  project creation, editing, saving, settings, draft recovery, and version
  restore with keyboard input only, and checks the accessibility tree exposes
  names for interactive controls.
 - Final local gate run on 2026-12-28: Rust tests, clippy, `pnpm typecheck`,
  `pnpm build`, 94 Playwright tests, Android release builds, and Windows
  release build passed after the touch pressure and security hardening waves.
- Windows 11 target smoke measurement on 2026-12-28: native window creation to
  responsive state 83 ms; shell plus six WebView2 processes 435.1 MiB working
  set after three seconds idle (35.0 MiB shell, 400.1 MiB WebView2).

- Desktop release `v0.1.0` published from tag `v0.1.0` (workflow run
  `52339487457`): Windows, Linux, and both macOS packages with signed updater
  manifests; rolling `updater-stable/latest.json` covers all 11 platform
  entries; `SHA256SUMS` is attached to the release. Manual update and decline
  verification on an installed previous build remains open.

## Remaining work

### Phase 1

- Multiple workspace roots (current settings expose one projects folder).
- Native directory picker; folder paths are typed.
- Project lock / single-instance protection.

### Phase 3

No open Phase 3 implementation items. Post-MVP extensions include richer
offline language rules and broader browser spellcheck integration.

### Phase 4

- No implementation items remain. Physical Android tablet touch and stylus
  manual QA is tracked in `docs/testing/MANUAL_QA_CHECKLIST.md`; the tablet
  emulator pass is recorded in `docs/development/ANDROID.md`.

### Phase 5

- Plugin execution remains post-MVP; the permission model, reserved schema, and
  security review inputs are documented in `PLUGIN_SDK.md` and `DATA_FORMAT.md`.

### Phase 6

- Manual updater verification on an installed previous build, including
  decline and beta/development channel checks.
- Target-hardware long-session memory and library-scale search measurements; the
  development core baseline and Windows 11 startup and idle-memory smoke numbers
  are recorded in `TESTING_STRATEGY.md`, and current tests cover series-scale
  and map-scale budgets.
- Manual screen reader and platform-specific keyboard review; automated
  keyboard-only onboarding, project creation, editing, saving, settings, draft
  recovery, version restore, accessible-name, contrast, and 150% text scaling
  checks run in CI.
- Full release checklist completion.
- Final owner sign-off on `MVP_ACCEPTANCE_CHECKLIST.md`.

## Limits

- Project contents and sync credentials are not encrypted at rest; transport is
  TLS and credentials live in app-private settings. Portable transfer packages,
  manual full backups, and scheduled automatic backups can be password or key
  encrypted; app lock uses an Argon2 password hash in an app-private file and the
  automatic backup key is app-private with owner-only permissions, while project
  files remain unencrypted.
- Conflict review includes paragraph-level comparison and a paragraph merge
  builder; semantic/manual merge of arbitrary structural changes is still manual.
- App lock gates the interface and project, settings mutation, client sync, and
  updater IPC commands through backend lock state; the LAN sync host process
  remains active for paired devices while the local window is locked. The
  browser preview uses an unsalted SHA-256 hash for app lock, which is only a
  preview fallback and not the desktop implementation.
- Plugins are post-MVP; no plugin execution or cache layer exists.
- Desktop release `v0.1.0` is published and has a signed `updater-stable`
  manifest; manual updater verification on a previous install, and beta and
  development channel checks remain open. Android test APKs are signed with
  the debug certificate.
- The Docker emulator and physical Android device cover the main UI flow, but
  rotation, tablets, hardware camera edge cases, and all three desktop OS
  packages still need the manual QA pass.
