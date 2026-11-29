# Architecture

Status: Phase 2 in progress. Phase 1 core, interface, and command layer exist and
are tested on this workstation; the desktop shell is not linked here and Android
has no project yet. Sections marked planned describe approved design that is not
implemented. The SRS holds the requirements; this document holds the technical
shape.

## Constraints from the development environment

The workstation that produced this foundation has no root access, no system
C compiler, no WebKitGTK development libraries, and no Android SDK or JDK.
Rust 1.100.1 and Zig 0.14.1 were installed under the user account; Zig supplies
the C compiler and linker that Rust and the bundled SQLite build need. As a
result:

- `crates/istorya-core` builds and its tests run on this workstation.
- `src-tauri` is authored to the Tauri 2 interface but cannot link here. CI
  installs `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libsoup-3.0-dev`, and the
  Rust toolchain, then builds the shell.
- Android builds require the Android SDK, NDK, and JDK. None are present, so
  Android is documented and staged, not verified.

These limits are recorded in `docs/development/PROGRESS.md` and the build guide.

## Repository layout

```
crates/istorya-core/   Rust library: models, storage, SQLite, index, settings, AI gate
src-tauri/             Tauri 2 shell: command handlers, window config, capabilities
src/                   React + TypeScript frontend
src/platform/          Typed IPC client and the browser dev adapter
e2e/                   Playwright tests
docs/                  Requirements, architecture, roadmap, specs, progress
```

## Layering

```
React UI
  |  typed IPC (src/platform/ipc.ts)
Tauri command layer (src-tauri/src/lib.rs)
  |  plain Rust calls, no business logic
istorya-core
  |-- project      manifest, create/open/list, path containment, reindex
  |-- manuscript   book/chapter/scene tree, atomic writes, front matter
  |-- db           SQLite connection, migrations, integrity, backups
  |-- index        document index, FTS5 search, snippets
  |-- settings     app settings, AI consent record
  |-- ai           consent gate, capability checks
  |-- recovery     crash journal
  |-- versions     document snapshots and restore
  |-- integrity    project validation report
```

Rules:

- The UI never touches the file system or SQLite directly. It calls commands.
- Commands validate arguments, call core, and map errors to a stable error code.
- Core owns every path decision. It rejects paths that escape a project root.
- Settings and AI consent are read by the core gate, never trusted from the UI.

## Canonical identifiers

- Project: UUID v7 string in `istorya.yaml`. Phase 1 generates UUID v4 with the
  `uuid` crate; the schema accepts any UUID string.
- Book, chapter, scene: UUID v4 strings in YAML front matter.
- Wiki entity and relationship IDs: UUID strings in SQLite.
- File names are derived from IDs, so retitling never moves files.

## Storage model

```
<project>/
  istorya.yaml                 manifest, format version, project ID
  manuscript/
    books/<book-id>/book.md
    books/<book-id>/chapters/<chapter-id>/chapter.md
    books/<book-id>/chapters/<chapter-id>/scenes/<scene-id>.md
  research/                    Markdown research notes (Phase 2)
  notes/                       Markdown notes (Phase 2)
  assets/                      images, maps, attachments
  istorya.db                   structured data and the derived search index
  .istorya/
    recovery/                  crash journal (per document JSON)
    versions/<doc-id>/         manuscript snapshots
    backups/                   pre-migration and manual DB backups
    logs/                      local diagnostics (reserved)
```

Full field definitions are in `docs/architecture/DATA_FORMAT.md`.

## Write safety

Every manuscript write:

1. Serialise front matter and body.
2. Write to a temp file in the same directory, flush and `fsync`.
3. Rename over the target (atomic on POSIX and NTFS within a volume).
4. Record a version snapshot when the content changed and the throttle allows.
5. Delete the recovery checkpoint for that document.
6. Update the document row in the search index. If the row is missing, reconcile
   the whole index.

SQLite runs in WAL mode with `foreign_keys=ON` and a busy timeout. Schema
migrations run inside a transaction and take a `VACUUM INTO` backup first.
Schema version 2 adds the manuscript index and FTS5 table.

## Search index

The index is derived from Markdown and lives in the project database.
`manuscript_docs` stores document metadata and the body once; `manuscript_fts`
is an FTS5 external-content table kept in sync by triggers. A fingerprint over
the body and metadata decides whether a document needs a write.

`Project::open` reconciles the index: it scans the manuscript once, updates rows
whose fingerprint changed, and deletes rows whose files are gone. Saves update a
single row. Creating a book, chapter, or scene runs a full reconciliation.

`Project::search` builds a safe prefix query from up to eight alphanumeric
tokens, joins the FTS table to the document table, orders by BM25, and returns
snippets plus the pre-limit total. Search covers manuscript documents now.
Wiki, relationship, research, map, and attachment results arrive later in Phase
2 and must pass spoiler filtering before the interface sees them.

The index is local and per project. It duplicates manuscript text inside that
project's database, so deleting a project folder removes the index with it.
Phase 2 does not watch external file edits; reopening the project reconciles.

## AI consent boundary

`AiGate` holds the persisted consent state: `Unset`, `Enabled`, or `Disabled`.
`Unset` and `Disabled` deny every capability with `AiDisabled`. Consent defaults
to `Unset`; the onboarding wizard is the only first-run path that can enable it.
The Tauri layer must call `AiGate::ensure` before constructing any runtime,
loading a model, or issuing a local or remote request. There is still no runtime
in the tree; the gate and its tests exist so Phase 3 has one enforced entry
point.

## Spoiler boundary (planned, Phase 3)

A `SpoilerEngine` will compute a visibility decision for a subject (field,
relationship, reference, graph node, map marker) against a reader profile's
progression. Repository functions will accept a `Viewer` and return only
permitted rows; the UI will never receive restricted rows and hide them later.
Phase 1 created the schema reservations (`canon_branches`,
`reader_profiles`, `progression`) and the design is recorded in the spec. No
spoiler filtering is active yet.

## Sync (planned, Phase 5)

Desktop hosts an authenticated TLS endpoint on the LAN. Android pairs by scanning
a QR payload containing host, port, certificate fingerprint, and a one-time
token. Changes travel as document IDs plus content hashes; conflicts produce two
preserved versions and a paragraph-level merge UI. Sync is not implemented in
Phase 1.

## Frontend

- React 19 + TypeScript, Vite build.
- No CSS framework; Renewly-based tokens in `src/styles/tokens.css`.
- Routing is a small state machine over: onboarding, library, workspace, settings.
- The editor is a Markdown text surface with word count, autosave, and search.
  Rich text remains later Phase 2 work.
- The binder can switch into search mode. Results come from the project index and
  selecting one opens that document.
- The browser adapter in `src/platform/browserAdapter.ts` persists projects in
  localStorage. It exists so the interface can run and be tested without the
  Tauri shell. It is not shipped as a second product and does not claim disk
  access; the Tauri build always uses the Rust core.

## Error model

Core errors carry a code and message:

| Code | Meaning |
|---|---|
| `io` | File system failure |
| `invalid_project` | Manifest missing, malformed, or incompatible |
| `unsupported_format_version` | Project format newer than the app |
| `not_found` | Document, version, or recovery entry absent |
| `db` | SQLite failure |
| `ai_disabled` | AI capability requested without consent |
| `unsafe_path` | Path escapes the project root |
| `integrity` | Project validation failed |

The UI shows the message and, for integrity failures, the report.
