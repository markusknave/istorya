ALTER TABLE wiki_entities ADD COLUMN reveal_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE wiki_fields ADD COLUMN reveal_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE entity_field_defs ADD COLUMN reveal_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE entity_references ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'
  CHECK (visibility IN ('public','progression_locked','author_only','hidden','custom'));
ALTER TABLE entity_references ADD COLUMN reveal_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE manual_reveals (
  profile_id   TEXT NOT NULL REFERENCES reader_profiles(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL,
  subject_id   TEXT NOT NULL,
  revealed     INTEGER NOT NULL CHECK (revealed IN (0,1)),
  updated_at   TEXT NOT NULL,
  PRIMARY KEY (profile_id, subject_type, subject_id)
);

CREATE TABLE spoiler_audit (
  id           TEXT PRIMARY KEY,
  profile_id   TEXT NOT NULL REFERENCES reader_profiles(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL,
  subject_id   TEXT NOT NULL,
  action       TEXT NOT NULL,
  created_at   TEXT NOT NULL
);
CREATE INDEX idx_spoiler_audit_profile
  ON spoiler_audit(profile_id, created_at DESC);
