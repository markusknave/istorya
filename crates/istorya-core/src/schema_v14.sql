CREATE TABLE map_features (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  layer_id TEXT REFERENCES map_layers(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  points_json TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#6b8f71',
  visibility TEXT NOT NULL DEFAULT 'public',
  reveal_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX map_features_map_idx ON map_features(map_id, created_at);
