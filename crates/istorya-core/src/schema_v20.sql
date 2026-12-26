CREATE TABLE asset_attributions (
  id TEXT PRIMARY KEY,
  asset_path TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  license TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX asset_attributions_path_idx ON asset_attributions(asset_path);
