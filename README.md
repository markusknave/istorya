# Istorya

A local-first desktop and Android application for writing novels, building the
world around them, and reading the result without spoiling the plot.

Istorya keeps manuscripts as Markdown files, structured worldbuilding in SQLite,
and reader views behind one spoiler boundary. No account, no telemetry, no
mandatory service. Apache-2.0, distributed through GitHub Releases.

![Writing surface with binder and inspector](assets/readme/workspace.png)

## Current state

The foundation is implemented and tested in the Rust core, the interface, and
the command layer. Android packaging is built and installable, and the desktop
shell links and opens under Xvfb and WSL. Desktop-to-Android synchronization and
QR camera pairing are implemented and verified on the headless Docker Android
emulator.

Working now, in the Rust core and the desktop command layer:

- Project creation and opening with a versioned manifest, per-project SQLite
  database, and integrity report.
- Manuscript storage as Markdown: books, chapters, optional scenes, YAML front
  matter, stable UUIDs, atomic writes.
- Autosave after five seconds of inactivity, a crash recovery journal, and
  manual version snapshots with restore. The editor reports word and character
  counts, reading time, words added in the current session, and an optional
  session word goal.
- A schema v16 project database: FTS5 indexes for manuscript text and wiki
  entries, plus seeded entity types, editable profile fields, aliases,
  references, relationships, templates with inherited fields, canon branch
  inheritance, reveal conditions, and structured mention detection.
- Document statuses persisted in front matter, with custom values offered through
  a remembered list. The inspector shows today, this week, this month, streaks,
  session/daily goals, and a month calendar.
- Editor typography controls for font, size, line height, and background, plus
  mirrored panel arrangement and named/default layouts.
- Project search that queries chapters, scenes, wiki entries, relationship
  metadata, and readable research or attachment files together, grouping results
  by source.
- A wiki mode for characters, locations, and the other built-in types: entry
  lists, profile forms, editable type definitions and fields, author-only field
  labels, typed relationships, references, and manuscript backlinks.
- Manual Markdown entity links from the inspector. Selected text becomes the
  label, the link carries the entity ID, and a grouped link list opens the wiki
  entry.
- An Edit and Preview switch renders headings, lists, quotes, code, emphasis,
  external links, and clickable entity links. Preview entity links open the wiki
  entry. Control+Shift+P toggles preview, and Escape returns to editing.
  Control+B and Control+I wrap the editor selection in Markdown emphasis. Control+K inserts the selected entity link, and Control+Alt+2 toggles an H2 heading on the current line. A formatting toolbar exposes bold, italic, heading, bullet and numbered lists, blockquote, inline code, strikethrough, clear formatting, and entity-link actions. Bold and italic toggle off when the selection is already marked, and the toolbar reflects active formatting. Focus mode hides the side panels until Escape or Control+Shift+F, and
  binder and inspector
  visibility persist across reloads with a reset control.
- Safe entity deletion: keep, remove, or replace manuscript wiki links while
  removing relationships, references, aliases, and mentions, never rewriting
  prose except by the chosen link policy.
- Reader Mode with independent reader profiles, per-profile reading progress,
  reveal-by-chapter progression, nested reveal conditions, manual overrides and
  audit history, reader-safe search, bookmarks, annotations, single/continuous
  layouts, distraction-free mode, and a filtered wiki that omits hidden
  entries, fields, relationships, and entity link IDs.
- A local AI manager with consent gating, loopback-only Ollama, LM Studio, and
  llama.cpp detection, model discovery and registration, task assignments,
  findings with statuses, an incremental project AI index, reusable context profiles,
  reader-safe context assembly, assistant execution against an assigned local
  model, AI continuity/language checks that create findings, a queued background
  check runner with cancel/retry, and analysis triggers for after-save,
  after-edits, interval, close, and before-export. Granular capability
  permissions and task-specific evaluation fixtures are included. Reader Mode
  exports only revealed content and autocomplete suggestions only visible entries. No model
  weights are bundled or downloaded; requests stay on loopback.
- External-change review: unchanged local editors reload automatically; local
  edits show a banner to reload/discard or keep local work.
- App settings, including a central AI consent gate that defaults to off and
  refuses every capability until the author enables it.
- Maps with markers, layers, backgrounds, features, snapshots, and continuity
  checks; a relationship graph; archive retention for deleted wiki and map
  entries with restore; full project backups and portable import/export.
- Onboarding, project library, three-panel writing workspace, wiki view, map
  view, graph view, reader mode, and settings screen.
- An Android app with app-private project storage, a bottom navigation bar, a
  full-screen manuscript drawer, and safe-area handling. See
  [Android builds](docs/development/ANDROID.md).
- Local device sync: the desktop runs an authenticated TLS host, pairs an
  Android device with a QR payload, shares selected projects, downloads and
  links projects, pulls and pushes changes, and syncs on launch and reconnect.
  When both copies change, the library offers a conflict review with side-by-side
  text, local or desktop choice, manual merge, and a stored resolution record.

Not built yet: paragraph-level diffing, plugins, manual transfer packages, and a
verified desktop package. The roadmap and the Future Implementation Registry
track each of them. The interface says "not yet" where a later phase applies
rather than pretending a feature exists.

![First-run setup](assets/readme/onboarding.png)

![Search across chapters, scenes, and wiki entries](assets/readme/search.png)

## How it fits together

```
React + TypeScript interface
        |  typed IPC
Tauri 2 command layer
        |  plain Rust calls
istorya-core
  project      manifest, paths, list, integrity
  manuscript   Markdown tree, atomic writes, front matter
  db           SQLite schema, migrations, backups
  index        document index, FTS5 search, snippets
  wiki         entity types, templates, fields, aliases, references, relationships
  settings     app settings, AI consent record
  ai           default-deny capability gate
  recovery     crash journal
  versions     document snapshots
```

The core has no Tauri dependency. The shell is outside the Cargo workspace so
core tests run on machines without WebKitGTK. Every project is a folder:

```
The Salt Road/
  istorya.yaml
  manuscript/books/<book-id>/chapters/<chapter-id>/chapter.md
  istorya.db
  assets/
  .istorya/recovery/
  .istorya/versions/
```

Details: [architecture](docs/architecture/ARCHITECTURE.md) and
[data format](docs/architecture/DATA_FORMAT.md).

## Build from source

Requirements: Rust stable, Node 22 or newer, pnpm 10, and the Tauri system
libraries for your platform. The full matrix and the no-root Zig workaround are
in [docs/guides/BUILD.md](docs/guides/BUILD.md).

```sh
pnpm install
cargo test -p istorya-core
pnpm typecheck
pnpm build
pnpm test:e2e
```

Desktop shell (needs WebKitGTK on Linux, WebView2 on Windows, Xcode tools on
macOS):

```sh
cargo check --manifest-path src-tauri/Cargo.toml
pnpm tauri build
```

Android (JDK 17, Android SDK 37, NDK 27.3, Rust Android targets):

```sh
pnpm android:build:debug
```

The APK lands under `src-tauri/gen/android/app/build/outputs/apk/`. Setup,
signing, and data paths are in [docs/development/ANDROID.md](docs/development/ANDROID.md).

Browser preview, which persists to localStorage and is used by the end-to-end
tests, not by the desktop build:

```sh
pnpm dev
```

## Tests

- Rust: 17 unit tests and 63 integration tests covering project lifecycle,
  Markdown storage, versioning, recovery, settings, path rejection, format
  version refusal, the AI gate's default-deny behaviour, FTS5 search, index
  reconciliation, wiki entity CRUD, template inheritance, relationships, wiki
  search, entity references, field definition editing, mention detection, field
  validation, entity link deletion policies, research-file search,
  series-scale indexing, reader profiles and progression, reader filtering,
  reveal conditions, manual overrides, bookmarks, annotations, AI-manager
  refusal and local runtime discovery, and migration from schema version 1.
- Playwright: onboarding, save across reload, recovery restore, chapter and scene
  creation, reopening an existing folder, manuscript search, AI consent
  switching, a wiki flow with profile fields, relationships, unified search,
  references, mention backlinks, entity-link deletion, canon inheritance,
  template inheritance, stale-label refresh, document status, typography and
  mirrored panels, reader progression/filtering/search/bookmarks/annotations,
  and reload checks.

Run `cargo test --workspace`, `pnpm typecheck`, and `pnpm test:e2e`.

## Repository

| Path | Contents |
|---|---|
| `crates/istorya-core` | Storage, project, settings, recovery, AI gate |
| `src-tauri` | Tauri shell and IPC commands |
| `src` | React interface |
| `e2e` | Playwright tests |
| `docs` | Requirements, architecture, Android builds, roadmap, specs, progress |
| `docs/roadmap/FUTURE_IMPLEMENTATIONS.yaml` | Machine-readable deferred work |

## Limits right now

- The desktop Tauri shell links and opens on the development workstation under
  Xvfb and WSL. A packaged desktop release still needs validation on Windows,
  macOS, and Linux.
- Android debug, universal release, and per-ABI release APKs build with the SDK,
  NDK, and JDK listed above. Release APKs remain unsigned until a release
  keystore is configured. The Docker Android 13 (API 33) emulator passed
  onboarding, storage, editor persistence, wiki, map, graph, reader, settings,
  and back-navigation checks. No physical device has run the APK. The sync host
  and client have Rust integration coverage plus an emulator pass over real TLS
  pairing, QR camera scanning with the real desktop payload, download, push,
  pull, conflict review, conflict-copy hiding, duplicate conflict reuse, and
  post-resolution push. A physical camera and physical Android device remain
  manual checks.
- Sync replaces a whole project bundle. When both sides change, the incoming
  copy is kept as a timestamped conflict project until the review screen
  resolves it. The review compares manuscript chapters and scenes at document
  level; a paragraph-level diff is FI-014. Documents added or deleted on only
  one side are not merged automatically.
- Sync credentials, device tokens, and transport certificates live in the
  app-private settings file. Project contents are not encrypted at rest yet
  (FI-011), and the host port is chosen by the operating system on each launch.
- The writing surface edits Markdown text. An optional rich-text mode edits
  paragraphs and headings with bold, italic, strikethrough, inline code, and
  entity links, with a rich toolbar for bold, italic, strikethrough, inline code,
  entity links, and clearing formatting; Ctrl+B and Ctrl+I apply bold and italic,
  and Ctrl+S saves the focused block. Quotes,
  list items, and code blocks are editable, and list items can be added with Enter
  or removed with Backspace when empty; table cells are editable, rows and
  columns can be added, and the selected row or column can be deleted. Preview
  renders tables. Raw HTML remains read-only. Focus mode hides panels but does not
  persist a layout.
- The wiki covers types, editable fields, aliases, relationships, references,
  search with quoted phrases, manuscript type filters, and `type:`, `title:`, and
  `body:` operators with fielded quoted phrases, structured mention
  detection, and manual Markdown links. A preview
  renders links and basic Markdown, but inline link editing in a rich-text
  surface, field validation rules, reveal conditions, and entity history are not
  built.
- Plugins are later work. Research, map, and attachment search, maps, graphs,
  the local AI manager, and local device sync are implemented.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
