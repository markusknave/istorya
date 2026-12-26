CREATE TABLE ai_index_sources (
  id           TEXT PRIMARY KEY,
  source_type  TEXT NOT NULL,
  source_id    TEXT NOT NULL,
  content      TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE(source_type, source_id)
);

CREATE TABLE ai_context_profiles (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL UNIQUE,
  instructions TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
