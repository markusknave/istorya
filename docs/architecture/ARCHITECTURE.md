# Architecture

Status: Phase 2 in progress. Phase 1 core, interface, and command layer exist and
are tested on this workstation; the desktop shell is not linked here and the
Android debug APK builds. Sections marked planned describe approved design that is not
implemented. The SRS holds the requirements; this document holds the technical
shape.

## Constraints from the development environment

The workstation that produced this foundation has no root access, no system
C compiler, and no WebKitGTK development libraries. Rust 1.100.1 and Zig 0.14.1
were installed under the user account; Zig supplies the C compiler and linker
that Rust and the bundled SQLite build need. JDK 17, Android SDK 37, and NDK
27.3 were also installed under a scratch directory for packaging. As a result:

- `crates/istorya-core` builds and its tests run on this workstation.
- `src-tauri` is authored to the Tauri 2 interface but cannot link here. CI
  installs `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libsoup-3.0-dev`, and the
  Rust toolchain, then builds the shell.
- Android builds with JDK 17, SDK 37, and NDK 27.3. `pnpm android:build:debug`
  produced a universal debug APK. The Android 30 emulator ran the interface and a
  real TLS pairing, download, push, pull, and conflict pass under software CPU
  emulation; no physical device has run it, and the conflict review UI is not
  built.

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
  |-- wiki         entity types, template fields, aliases, relationships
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
Schema version 11 adds reveal conditions, manual spoiler overrides, audit rows,
reader bookmarks/annotations, and local AI manager tables on top of the version 5
mentions and the version 3 entity templates, fields, aliases, references,
and relationship metadata.

## Search index

The search indexes live in the project database. The manuscript index is derived
from Markdown: `manuscript_docs` stores document metadata and the body once, and
`manuscript_fts` is an FTS5 external-content table kept in sync by triggers. A
fingerprint over the body and metadata decides whether a document needs a write.
The wiki index is derived from the entity tables and described below.

`Project::open` reconciles the index: it scans the manuscript once, updates rows
whose fingerprint changed, and deletes rows whose files are gone. Saves update a
single row. Creating a book, chapter, or scene runs a full reconciliation.

Search splits input on non-alphanumeric characters into at most eight tokens,
quotes each token, joins them with `AND`, and uses prefix matching. `Project::search`
queries `manuscript_fts`, joins it to the document table, orders by BM25, and
returns snippets plus the pre-limit total. `Project::search_wiki` applies the same
token rules to `wiki_fts`.

The workspace search panel calls both operations and groups manuscript and wiki
results. Selecting a manuscript hit opens the document. Selecting a wiki hit
switches to the wiki view and focuses that entity. Research, map, and attachment
results arrive later in Phase 2 and must pass spoiler filtering before the
interface sees them.

Both indexes are local and per project. They duplicate source text inside that
project's database, so deleting a project folder removes the indexes with it.
Phase 2 does not watch external file edits; reopening the project reconciles the
manuscript index. Wiki index rows are rebuilt inside the write transaction that
changes the entity or relationship.

## Wiki and relationships

Wiki entities live in the project database, never in Markdown. The storage model
separates three concepts:

- `wiki_entity_types`: the author-facing categories, seeded with fourteen
  built-ins and extensible with custom types.
- `entity_templates` and `entity_field_defs`: reusable field schemas. A template
  may inherit from another; fields merge by key, with the child overriding the
  parent. The resolved order is `sort_order`, section, then label.
- `wiki_entities`, `wiki_fields`, `entity_aliases`, `entity_references`, and
  `relationships`: instances, their JSON values, alternate names, links into
  manuscripts or external targets, and typed connections.
- `wiki_fts`: one full-text row per entity. It indexes names, aliases, summaries,
  type names, populated field labels and values, and relationship metadata. The
  core refreshes the row and its relationship partners after a write.

The core validates names, alias count and length, visibility values, field
types, relationship direction, and entity existence. Field values accept the
declared JSON shape; empty values delete the stored row. Writes that span aliases,
field rows, or schema changes run in a SQLite transaction.

Entity types can be renamed and their descriptions edited. Fields can be added,
updated, and deleted. Field keys are immutable after creation. A type without a
template gets one on its first field, so built-in types such as Location can gain
custom fields. Deleting a field removes its stored values for entries of that type
after the interface confirms the destructive action. Schema changes rebuild the
`wiki_fts` rows for every affected entry.

The Tauri layer exposes list, get, create, and update calls for types and
entities, field definition create, update, and delete, relationship list and
create, wiki search, mention listing and status changes, and reference create and
delete. The browser adapter mirrors
these operations over localStorage and seeds the same built-in type names, so the
Playwright flow exercises the interface rather than the Rust path. Only the Tauri
build touches SQLite.

Visibility is stored on fields, entities, and relationships, including
`author_only` for character secrets and notes. The author-facing wiki shows every
row. Reader Mode filtering is Phase 3 work and is not active.

Entity references point to manuscript documents, URLs, notes, or passages.
Document targets are checked against `manuscript_docs`; the other types stay free
text. References appear in the entity detail with create and delete controls.

## Entity mentions

Mention detection scans indexed manuscript content after project open, document
save, and entity name or alias changes. It matches entity names and aliases with
case folding and word boundaries, chooses the longest non-overlapping span, and
stores byte offsets in `entity_mentions`.

A unique match is accepted automatically. A surface shared by multiple entities
creates one suggested row per entity at the same offsets. The wiki detail panel
lists mentions with document title, snippet, status, and accept or reject actions.
Selecting a document title switches to the writing view and opens that document.
Mentions are keyed by entity ID, so they survive renames; a rebuild refreshes the
surface and offsets.

This stores structured links and backlinks. Manual links are also written into
Markdown as `[label](istorya://entity/<id>)`. The inspector wraps the current
selection or inserts at the caret, and groups links by entity for navigation.
Entity IDs keep links valid across renames. The inspector flags labels that no
longer match the current entity name and rewrites them on request. Preview mode
renders basic Markdown and turns entity links into buttons that open the wiki.
The edit surface remains a plain textarea; rich-text inline editing is later
work. ADR 0006 defines the Markdown-first rich-text block model and its staged
implementation. Control+Shift+P toggles preview, Escape returns to editing, and
Control+B and Control+I wrap selections in Markdown emphasis. Focus mode
hides the binder and inspector for the current session and exits
with Escape or Control+Shift+F. Binder and inspector visibility toggles persist
in local storage and
a Reset control restores both.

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

## Sync (Phase 5, implemented transport)

Desktop starts an authenticated TLS endpoint on the LAN. The host certificate is
signed by a per-installation CA; the QR payload carries the CA certificate, host,
port, one-time pairing token, and expiry. Android verifies the CA and exchanges
the token for a device token. The host keeps paired-device records and shares an
explicit project subset.

A shared project carries `.istorya/sync.json` with the remote project id and the
last local and remote revisions. The host serves project bundles and applies
pushes through the same bundle replacement path used by import. The client
downloads, links, pulls, pushes, and syncs all linked projects; the Android app
syncs on launch, on reconnect, and on a five-minute interval while it is
running. If both sides changed, the incoming bundle is installed as a timestamped
conflict copy and the local project is left intact. Revision comparison is at
project-bundle level; a side-by-side conflict review and merge UI remains
deferred (FI-014).

## Frontend

- React 19 + TypeScript, Vite build.
- No CSS framework; Renewly-based tokens in `src/styles/tokens.css`.
- Routing is a small state machine over: onboarding, library, workspace, settings.
- The workspace switches between a writing surface and a wiki view. The wiki has
  type, entry-list, and detail panes with profile fields, aliases, relationships,
  references, and detected mentions. The type editor renames types and manages
  field definitions. The inspector inserts Markdown entity links and lists them
  for navigation.
  Unsaved entity edits are explicit: the form has a save action. The entity form
  blocks saving when a required field with no default is empty.
- The editor is a Markdown text surface with word count, session word delta,
  an optional session goal, autosave, and search.
  A rich-text mode is available from the editor view switch. It edits paragraph
  and heading blocks through a contenteditable surface and serializes supported
  inline emphasis and links back to Markdown. Lists, quotes, code, tables, and raw
  HTML remain read-only in that mode. The Markdown source editor stays available.
- The binder can switch into search mode. Results come from the manuscript and
  wiki indexes, grouped by source. Selecting a manuscript result opens that
  document; selecting a wiki result switches to the wiki and opens the entry.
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
