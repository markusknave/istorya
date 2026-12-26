# Database and data format specification

Status: Phase 3 in progress. Schema version 11 adds reader bookmarks,
annotations, reveal conditions, manual spoiler overrides, audit rows, and the
local AI manager tables on top of the version 5 entity model. Tables marked reserved exist but no
current code writes to them. Changing this file and the schema requires a
migration.

## Project directory

```
<project>/
  istorya.yaml
  manuscript/
    books/
      <book_id>/
        book.md
        chapters/
          <chapter_id>/
            chapter.md
            scenes/
              <scene_id>.md
  research/           optional in Phase 1
  notes/              optional in Phase 1
  assets/             images, maps, attachments
  istorya.db
  .istorya/
    recovery/<document_id>.json
    versions/<document_id>/<utc-timestamp>_<short-id>.md
    backups/<utc-timestamp>.db
    logs/
```

IDs are lowercase UUID strings. File and directory names are IDs, so renaming a
title never moves a file. `order` in front matter controls display order; gaps
are allowed and order is normalised on rewrite.

### Manuscript branching readiness

Manuscript identity is independent of location and title: front matter carries
the document UUID, type, order, and status. Version snapshots are stored under
the same document ID, so an alternate branch can be represented later by adding
an optional branch ID to front matter and resolving a document ID through a
branch-aware index, without changing chapter or scene IDs. The canon branch table
already models alternate continuity for wiki data. The Phase 2 UI does not expose
manuscript branches; the data model and snapshot path reserve the extension.

## Manifest: `istorya.yaml`

```yaml
format: istorya-project
format_version: 1
project_id: 0d9c2f0e-...-...
title: The Salt Road
author: ""
created_at: 2026-11-29T10:00:00Z
updated_at: 2026-11-29T10:32:11Z
minimum_app_version: 0.1.0
paths:
  manuscript: manuscript
  assets: assets
  database: istorya.db
```

Rules:

- `format` must equal `istorya-project`.
- `format_version` is an integer. The app reads 1. A higher value fails with
  `unsupported_format_version`; the app never rewrites a newer project.
- `paths` are relative to the project root and must not contain `..`. Format
  version 1 fixes them to `manuscript`, `assets`, and `istorya.db`; a later
  format version may allow other names.
- `title` is at most 200 characters; an empty title is invalid.
- Unknown keys are not preserved. Phase 1 writes the manifest once at creation
  and does not rewrite it. Project recency comes from manuscript file times.

## Markdown front matter

Closed YAML block at the top of every manuscript file:

```markdown
---
id: 6d0f3a2c-...
type: chapter
title: The mill road
order: 1
status: draft
created_at: 2026-11-29T10:00:00Z
updated_at: 2026-11-29T10:05:00Z
---

Body text starts here.
```

| Key | Type | Notes |
|---|---|---|
| `id` | UUID string | Required, must match file name |
| `type` | `book`, `chapter`, `scene` | Required |
| `title` | string | Required, max 200 chars |
| `order` | integer | Required, >= 0 |
| `status` | string | Optional; Phase 2 makes statuses configurable |
| `created_at` | RFC 3339 UTC | Required on write |
| `updated_at` | RFC 3339 UTC | Required on write |

Body is UTF-8 Markdown without the front matter. Word count is computed on
whitespace-separated tokens over the body. Character count is body character
count excluding line endings normalisation.

Scene files may be absent. A chapter's own body is its chapter-level prose; scenes
hold their own body. Phase 1 writes both.

## SQLite schema (version 11)

Connection pragmas: `journal_mode=WAL`, `synchronous=NORMAL`,
`foreign_keys=ON`, `busy_timeout=5000`.

```sql
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE canon_branches (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  parent_id   TEXT REFERENCES canon_branches(id) ON DELETE RESTRICT,
  is_default  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE TABLE reader_profiles (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  canon_branch_id TEXT NOT NULL REFERENCES canon_branches(id),
  created_at      TEXT NOT NULL
);

CREATE TABLE progression (
  profile_id TEXT NOT NULL REFERENCES reader_profiles(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  revealed_at TEXT NOT NULL,
  PRIMARY KEY (profile_id, chapter_id)
);

CREATE TABLE wiki_entity_types (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  schema_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE wiki_entities (
  id              TEXT PRIMARY KEY,
  type_id         TEXT NOT NULL REFERENCES wiki_entity_types(id),
  name            TEXT NOT NULL,
  canon_branch_id TEXT REFERENCES canon_branches(id),
  visibility      TEXT NOT NULL DEFAULT 'public'
                  CHECK (visibility IN ('public','progression_locked','author_only','hidden','custom')),
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX idx_wiki_entities_type ON wiki_entities(type_id);
CREATE INDEX idx_wiki_entities_name ON wiki_entities(name COLLATE NOCASE);

CREATE TABLE wiki_fields (
  entity_id  TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  field_key  TEXT NOT NULL,
  value_json TEXT NOT NULL,
  visibility TEXT,
  PRIMARY KEY (entity_id, field_key)
);

CREATE TABLE relationships (
  id                TEXT PRIMARY KEY,
  from_entity_id    TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  to_entity_id      TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  kind              TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  visibility        TEXT NOT NULL DEFAULT 'public',
  created_at        TEXT NOT NULL
);
CREATE INDEX idx_relationships_from ON relationships(from_entity_id);
CREATE INDEX idx_relationships_to ON relationships(to_entity_id);

CREATE TABLE version_snapshots (
  id          TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  word_count  INTEGER NOT NULL,
  file        TEXT NOT NULL
);
CREATE INDEX idx_versions_document ON version_snapshots(document_id, created_at DESC);

CREATE TABLE recovery_entries (
  document_id  TEXT PRIMARY KEY,
  created_at   TEXT NOT NULL,
  payload_file TEXT NOT NULL
);
```

`recovery_entries` is reserved. Phase 1 stores recovery checkpoints as JSON files
under `.istorya/recovery/` and does not write this table.

### Schema version 2 additions

```sql
CREATE TABLE manuscript_docs (
  doc_id       TEXT PRIMARY KEY,
  doc_type     TEXT NOT NULL CHECK (doc_type IN ('book','chapter','scene')),
  book_id      TEXT,
  chapter_id   TEXT,
  title        TEXT NOT NULL,
  path         TEXT NOT NULL,
  order_index  INTEGER NOT NULL,
  word_count   INTEGER NOT NULL,
  updated_at   TEXT NOT NULL,
  content      TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  fingerprint  TEXT NOT NULL,
  indexed_at   TEXT NOT NULL
);
CREATE INDEX idx_manuscript_docs_type ON manuscript_docs(doc_type);
CREATE INDEX idx_manuscript_docs_book ON manuscript_docs(book_id);
CREATE INDEX idx_manuscript_docs_chapter ON manuscript_docs(chapter_id);

CREATE VIRTUAL TABLE manuscript_fts USING fts5(
  title,
  content,
  content='manuscript_docs',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);
```

Three triggers keep `manuscript_fts` aligned with `manuscript_docs` on insert,
update, and delete. `manuscript_fts` is an external-content table, so the body is
stored once in `manuscript_docs`; FTS shadow tables hold the inverted index.
`content_hash` hashes the body. `fingerprint` hashes the ID, type, parents,
title, path, order, word count, and body, and decides whether a write is needed.

`schema_migrations` is not used; the schema version lives in `PRAGMA user_version`.
Schema version 17 is current. Migrations 1 through 17 cover project storage,
search indexes, wiki, reports, AI, maps, backups, archive entries, and map-layer
properties. Migration 1 creates the version 1 tables and seeds:

- `canon_branches`: `main` (default)
- `reader_profiles`: `default` bound to `main`
- `meta`: `app_version`, `created_at`

Migration 2 creates the index table, the FTS table, and the triggers.

### Schema version 3 additions

Migration 3 adds structured wiki profiles and relationship metadata:

```sql
CREATE TABLE entity_templates (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  description        TEXT NOT NULL DEFAULT '',
  parent_template_id TEXT REFERENCES entity_templates(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);

CREATE TABLE entity_field_defs (
  id              TEXT PRIMARY KEY,
  template_id     TEXT NOT NULL REFERENCES entity_templates(id) ON DELETE CASCADE,
  field_key       TEXT NOT NULL,
  label           TEXT NOT NULL,
  field_type      TEXT NOT NULL,
  required        INTEGER NOT NULL DEFAULT 0,
  default_json    TEXT,
  options_json    TEXT NOT NULL DEFAULT '[]',
  validation_json TEXT NOT NULL DEFAULT '{}',
  section         TEXT NOT NULL DEFAULT '',
  sort_order      INTEGER NOT NULL DEFAULT 0,
  visibility      TEXT NOT NULL DEFAULT 'inherit',
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  UNIQUE(template_id, field_key)
);
CREATE INDEX idx_entity_field_defs_template ON entity_field_defs(template_id);
```

`wiki_entity_types` gains `description`, `icon`, `color`, `is_builtin`,
`template_id`, `sort_order`, `created_at`, and `updated_at`. `wiki_entities` gains
`summary` and an optional entity-level `template_id`. `wiki_fields` gains
`field_def_id` and `updated_at`. `relationships` gains `label`, `direction`,
`start_date`, `end_date`, `reveal_json`, `canon_branch_id`, and `updated_at`.

Two supporting tables are added:

```sql
CREATE TABLE entity_aliases (
  entity_id  TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  alias      TEXT NOT NULL,
  normalized TEXT NOT NULL,
  PRIMARY KEY (entity_id, alias)
);
CREATE INDEX idx_entity_aliases_normalized ON entity_aliases(normalized);

CREATE TABLE entity_references (
  id             TEXT PRIMARY KEY,
  entity_id      TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  reference_type TEXT NOT NULL CHECK (
                   reference_type IN ('document','url','note','passage')
                 ),
  target         TEXT NOT NULL,
  label          TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL
);
CREATE INDEX idx_entity_references_entity ON entity_references(entity_id);
```

The migration seeds a `Character profile` template with eight fields: full name,
appearance, personality, background, abilities, goals, secrets, and author notes.
`secrets` and `notes` default to `author_only` visibility. It also seeds fourteen
built-in entity types: Character, Location, Nation or civilization, Organization
or faction, Species or race, Creature, Item or artifact, Weapon or equipment,
Magic system or technology, Historical event, Historical period or era, Religion
or belief system, Language, and Concept or term.

Field definitions are resolved through the template chain. A child field with the
same key replaces the inherited definition. The resolved list is ordered by
`sort_order`, then section, then label. Entity values live in `wiki_fields` as
JSON; a null value deletes the row. Relationships store both endpoints, kind,
optional label and description, direction (`directed` or `bidirectional`), and
optional start and end labels.

The type editor creates or updates `wiki_entity_types` and
`entity_field_defs`. Field keys are immutable after creation. A type with no
template gets one when its first field is added. Deleting a field removes the
definition and the matching `wiki_fields` rows for entries of that type in one
transaction; the interface asks for confirmation first. Every schema change
rebuilds the `wiki_fts` rows for the affected entries. Required flags are stored
on the definition and enforced by the entity form, not by the core API.

Migration procedure:

1. Read `user_version`.
2. If it is greater than the app's schema version, refuse to open (`db` error
   with an explanation).
3. If lower, `VACUUM INTO .istorya/backups/<timestamp>.db`.
4. Apply the required steps in one transaction, then set `user_version` to the
   current schema version (17).
5. Run `PRAGMA integrity_check`; non-`ok` becomes a reported integrity issue.
6. Reconcile the document index from Markdown. A version 1 project has no index
   rows, so opening it indexes every document.

### Schema version 4 additions

Migration 4 adds a full-text index over wiki entries and relationship metadata:

```sql
CREATE VIRTUAL TABLE wiki_fts USING fts5(
  entity_id UNINDEXED,
  name,
  aliases,
  summary,
  fields,
  relationships,
  type_name,
  tokenize='unicode61 remove_diacritics 2'
);
```

The index stores one row per entity. `fields` contains field labels, sections,
keys, and stored JSON values. `relationships` contains the kind, label, description, and
date labels for each relationship touching the entity. Endpoint names are not
duplicated in that column because each endpoint is indexed separately. The
migration backfills every existing entity with correlated subqueries.

The core rebuilds an entity row inside the same transaction after an entity
create, entity update, or relationship create. Updates also rebuild each linked
entity so a rename refreshes the relationship text in both rows. The index is
derived data; deleting the project removes it.

### Schema versions 6 through 11 additions

- Version 6: entity and field `reveal_json`, reference visibility/reveal,
  `manual_reveals`, and `spoiler_audit`.
- Version 7: `reader_bookmarks` and `reader_annotations`.
- Version 8: `ai_runtimes`, `ai_models`, `ai_assignments`, `ai_findings`, and
  `ai_schedule`. AI endpoints are restricted to loopback addresses.
- Version 9: `ai_index_sources` and `ai_context_profiles`.
- Version 10: `ai_jobs` for queued background checks and their outcomes.
- Version 11: `ai_permissions` for per-capability AI policy.

### Schema version 5 additions

Migration 5 adds the mention table used for automatic entity detection:

```sql
CREATE TABLE entity_mentions (
  id           TEXT PRIMARY KEY,
  entity_id    TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  document_id  TEXT NOT NULL REFERENCES manuscript_docs(doc_id) ON DELETE CASCADE,
  surface      TEXT NOT NULL,
  start_offset INTEGER NOT NULL,
  end_offset   INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'accepted'
               CHECK (status IN ('accepted','suggested','rejected')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE(document_id, entity_id, start_offset, end_offset)
);
CREATE INDEX idx_entity_mentions_entity ON entity_mentions(entity_id, status);
CREATE INDEX idx_entity_mentions_document ON entity_mentions(document_id);
```

The table stores byte offsets into the indexed manuscript content. Deleting a
document cascades its mentions. The migration creates an empty table; opening
the project rebuilds mentions because project open reconciles the manuscript
index first.

Migrations are cumulative: a version 1 database runs steps 1 through 5 in order.
The version 1 migration test exercises that chain and checks the seeded types.
The version 3 upgrade test drops the wiki search and mention tables, creates an
entity, reopens the project, and verifies the search backfill.

## Search index

The index is derived data. Markdown remains the source of truth.

- Opening a project scans the manuscript once, reads each document, and compares
  the fingerprint with `manuscript_docs`. Changed rows are written; unchanged
  rows are skipped.
- A save updates that document's row in place. Creating a book, chapter, or scene
  runs a full reconciliation.
- Index rows whose files are gone are deleted. A file that fails to parse is
  reported by the integrity check and is not indexed.
- Reconciliation happens on open and on create or save. Phase 2 does not watch
  the file system yet, so edits made in another editor appear after the project
  is reopened.
- Manuscript search covers books, chapters, and scenes through `manuscript_fts`.
- Wiki search covers entity names, aliases, summaries, field labels and values,
  type names, and relationship kind, label, description, and date labels through
  `wiki_fts`. Endpoint names are excluded so an entity name does not duplicate
  its relationship partners into the results.
- Research notes, maps, and attachments join the index in later Phase 2 work.
- The workspace search panel queries both indexes and groups the results.

Search input is split on non-alphanumeric characters into at most eight tokens.
Each token is quoted and becomes a prefix term joined with `AND`. Punctuation
cannot inject FTS5 operators. Results are ordered by BM25, limited to 100, and
report the total number of matching rows before the limit. The snippet column
comes from FTS5. Manuscript title-only matches fall back to the start of the
body. Search is conventional and local. It never calls AI, so it works with AI
consent unset or disabled.

## Entity mentions

Detection runs after the manuscript index changes: project open, document save,
entity creation, and entity rename or alias update. It searches entity names and
aliases, case-insensitively, with word-boundary checks. Names shorter than two
characters are ignored. Matches that overlap a longer accepted span are skipped.

A surface that maps to one entity becomes `accepted`; a surface shared by several
entities creates one `suggested` row per entity at the same offsets. Manual
accept, reject, and restore changes update `status`. Rebuilds preserve the status
for the same entity, document, and offsets. Mentions reference entity IDs, so a
rename does not orphan them; the next rebuild discovers the new name.

Offsets are byte positions in the indexed content. Lowercasing can change byte
lengths for rare Unicode cases, so a match can fall back to an empty surface. The
mention is still keyed by entity and offsets.

Manual links are ordinary Markdown links with an `istorya` URI:

```markdown
[Mara Venn](istorya://entity/6d0f3a2c-...)
```

The label remains readable in any Markdown editor. The entity ID is the stable
identity, so renaming the wiki entry does not break the link. The inspector
inserts the link, groups occurrences by entity, and offers to rewrite stale
labels to the current name. Preview mode renders these links as clickable wiki
navigation; a rich-text inline editor is not implemented.

## Entity references

`entity_references` links a wiki entry to a document, URL, note, or passage.
`target` is the manuscript document ID for a document reference, a URL for a URL
reference, and free text for notes and passages. The core rejects unknown
reference types, empty targets, and document IDs that are absent from
`manuscript_docs`. References are created and deleted through the command layer,
listed inside the entity detail, and shown in the wiki reference section.

## Recovery journal

`.istorya/recovery/<document_id>.json`:

```json
{
  "documentId": "…",
  "content": "unsaved text",
  "createdAt": "2026-11-29T10:05:00Z",
  "baseHash": "sha256 of the last saved content"
}
```

The frontend checkpoints after 1.5 seconds without a keystroke. A successful save
deletes the file. On open, entries whose content differs from the saved file are
shown as recoverable; identical entries are discarded. `baseHash` is recorded for
future reconciliation and is not yet the comparison key.

## Version snapshots

A save that changes content can write
`.istorya/versions/<document_id>/<created_at>_<short-id>.md` containing the
document body only, then insert a row in `version_snapshots`. Front matter and
timestamps are stored in the row and rewritten on restore. Automatic snapshots
are throttled to one per document per 60 seconds. Restoring a version calls the
save path with a forced snapshot, so the restored-from version stays available.

## Path containment

All project-relative paths are normalised and checked against the canonical
project root. A path containing a parent segment, an absolute prefix, or a
symlink that resolves outside the root is rejected with `unsafe_path`.

## Synchronization files

- `.istorya/sync.json` stores the host URL, remote project id, last local and
  remote revisions, last sync time, and the last error for a linked project.
- `.istorya/conflict.json` marks an incoming conflict copy. It stores the local
  source path, both project ids, the remote revision, and the creation time.
- `.istorya/conflict-resolutions/resolution-<timestamp>.json` records which
  documents were resolved and whether local, desktop, or merged text was used.

Conflict copies never carry `.istorya/sync.json`; they are review material, not
another sync peer.

## Implemented schema groups

- Research, map, and attachment search is implemented through the project
  search indexes.
- Map tables include `maps`, `map_layers` (with visibility, opacity, lock,
  ordering, blend mode, and group name), `map_markers`, `map_features`, and
  `map_snapshots` (migrations 12 to 14, 17, 18, 19, and 21). The
  `maps.grid_json` object stores grid size, visibility, scale, unit, and shape
  (`square` or `hex`); `map_features.texture` stores an optional terrain
  texture (`grass`, `water`, `hatch`, or `dots`) and `map_features.pressure`
  stores a 0 to 1 stroke pressure value.
- Graph data uses the wiki relationship tables; no separate graph tables exist.
- Backup and archive state use `backup_policy` and `archive_entries`
  (migrations 15, 16, and 22); `backup_policy.encrypt_scheduled` enables
  local-key encryption for scheduled automatic backups. The local backup key is
  stored outside project folders beside app settings.
- Sync and conflict state use project files, not new tables.
- Asset attribution records use `asset_attributions` (migration 20) keyed by
  project-relative asset path, with title, author, source URL, license, and
  notes.

## Reserved for post-MVP

- `plugin_registry`, `plugin_permissions`: plugin foundations are recorded but
  plugin execution remains post-MVP.

Adding any reserved tables means a new migration and an update to this file.
