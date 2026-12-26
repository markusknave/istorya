CREATE TABLE reader_bookmarks (
  id          TEXT PRIMARY KEY,
  profile_id  TEXT NOT NULL REFERENCES reader_profiles(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL,
  label       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL,
  UNIQUE(profile_id, document_id, label)
);

CREATE TABLE reader_annotations (
  id          TEXT PRIMARY KEY,
  profile_id  TEXT NOT NULL REFERENCES reader_profiles(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL,
  quote       TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_reader_annotations_profile
  ON reader_annotations(profile_id);
