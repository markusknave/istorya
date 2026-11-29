# Istorya

A local-first desktop application for writing novels, building the world around
them, and reading the result without spoiling the plot.

Istorya keeps manuscripts as Markdown files, structured worldbuilding in SQLite,
and reader views behind one spoiler boundary. No account, no telemetry, no
mandatory service. Apache-2.0, distributed through GitHub Releases.

![Writing surface with binder and inspector](assets/readme/workspace.png)

## Current state

The Phase 1 foundation is implemented and tested in the Rust core, the interface,
and the command layer. Phase 1 as a whole is not complete: the desktop shell has
not been linked here, and no Android project exists yet. Phase 2 has started with
the document index and manuscript search.

Working now, in the Rust core and the desktop command layer:

- Project creation and opening with a versioned manifest, per-project SQLite
  database, and integrity report.
- Manuscript storage as Markdown: books, chapters, optional scenes, YAML front
  matter, stable UUIDs, atomic writes.
- Autosave after five seconds of inactivity, a crash recovery journal, and
  manual version snapshots with restore.
- A schema v2 document index with SQLite FTS5 search across chapter and scene
  titles and text, prefix matching, snippets, and a binder search mode.
- App settings, including a central AI consent gate that defaults to off and
  refuses every capability until the author enables it.
- Onboarding, project library, three-panel writing workspace, and settings screen.

Not built yet: the wiki, automatic entity linking, spoiler engine, Reader Mode,
local AI runtime, maps and graphs, import and export, synchronization, plugins,
rich-text editing, and search outside the manuscript. The roadmap and the Future
Implementation Registry track each of them. The interface says "not yet" where a
later phase applies rather than pretending a feature exists.

![First-run setup](assets/readme/onboarding.png)

![Search across chapters and scenes](assets/readme/search.png)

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

Browser preview, which persists to localStorage and is used by the end-to-end
tests, not by the desktop build:

```sh
pnpm dev
```

## Tests

- Rust: 15 unit tests and 21 integration tests covering project lifecycle,
  Markdown storage, versioning, recovery, settings, path rejection, format
  version refusal, the AI gate's default-deny behaviour, FTS5 search, index
  reconciliation, and migration from schema version 1.
- Playwright: onboarding, save across reload, recovery restore, chapter and scene
  creation, reopening an existing folder, search and result navigation, and AI
  consent switching.

Run `cargo test --workspace`, `pnpm typecheck`, and `pnpm test:e2e`.

## Repository

| Path | Contents |
|---|---|
| `crates/istorya-core` | Storage, project, settings, recovery, AI gate |
| `src-tauri` | Tauri shell and IPC commands |
| `src` | React interface |
| `e2e` | Playwright tests |
| `docs` | Requirements, architecture, roadmap, specs, progress |
| `docs/roadmap/FUTURE_IMPLEMENTATIONS.yaml` | Machine-readable deferred work (58 entries) |

## Limits right now

- The Tauri shell is authored and checked by CI. The workstation that produced
  this phase had no WebKitGTK development libraries and no root access, so the
  shell was not linked here.
- Android is not verified. No Android SDK, NDK, or JDK was available.
- The writing surface edits Markdown text. Rich text is Phase 2.
- Search, wiki, maps, sync, and AI runtime are Phase 2 to Phase 5 work.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
