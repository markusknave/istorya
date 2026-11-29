# Database and data format specification

Status: Phase 1. Tables marked reserved exist in schema v1 but no Phase 1 code
writes to them. Changing this file and the schema requires a migration.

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

## SQLite schema v1

Connection pragmas: `journal_mode=WAL`, `synchronous=FULL` on first open then
`NORMAL`, `foreign_keys=ON`, `busy_timeout=5000`.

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

`schema_migrations` is not used; the schema version lives in `PRAGMA user_version`.
Each migration is `(from_version, to_version, SQL)`. Migration 1 creates the
tables above and seeds:

- `canon_branches`: `main` (default)
- `reader_profiles`: `default` bound to `main`
- `meta`: `app_version`, `created_at`

Migration procedure:

1. Read `user_version`.
2. If it is greater than the app's schema version, refuse to open (`db` error
   with an explanation).
3. If lower, `VACUUM INTO .istorya/backups/<timestamp>.db`.
4. Apply migrations in one transaction each, then set `user_version`.
5. Run `PRAGMA integrity_check`; non-`ok` becomes a reported integrity issue.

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

## Reserved for later phases

- `manuscript_docs` index for search: Phase 2.
- `entities_fts` / `search_index` virtual tables: Phase 2.
- `maps`, `map_layers`, `map_markers`: Phase 4.
- `graph_*`: Phase 4.
- `plugin_registry`, `plugin_permissions`: post-MVP.
- `sync_*`, `conflict_*`, `archive_*`: Phase 5.

Adding any of these means a new migration and an update to this file.
