ALTER TABLE backup_policy
  ADD COLUMN archive_retention_days INTEGER NOT NULL DEFAULT 60;

CREATE TABLE archive_entries (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  data_json TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX archive_entries_expiry_idx ON archive_entries(expires_at, deleted_at);
