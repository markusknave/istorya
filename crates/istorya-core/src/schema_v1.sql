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
  profile_id  TEXT NOT NULL REFERENCES reader_profiles(id) ON DELETE CASCADE,
  chapter_id  TEXT NOT NULL,
  revealed_at TEXT NOT NULL,
  PRIMARY KEY (profile_id, chapter_id)
);

CREATE TABLE wiki_entity_types (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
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
  id             TEXT PRIMARY KEY,
  from_entity_id TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  to_entity_id   TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  visibility     TEXT NOT NULL DEFAULT 'public',
  created_at     TEXT NOT NULL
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
