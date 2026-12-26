CREATE TABLE maps (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  parent_map_id TEXT REFERENCES maps(id) ON DELETE SET NULL,
  background_path TEXT,
  width REAL NOT NULL DEFAULT 1600,
  height REAL NOT NULL DEFAULT 1000,
  grid_json TEXT NOT NULL DEFAULT '{"size":50,"visible":true}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE map_layers (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX map_layers_map_idx ON map_layers(map_id, position);

CREATE TABLE map_markers (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  layer_id TEXT REFERENCES map_layers(id) ON DELETE SET NULL,
  entity_id TEXT REFERENCES wiki_entities(id) ON DELETE SET NULL,
  label TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'public',
  reveal_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX map_markers_map_idx ON map_markers(map_id, created_at);
CREATE INDEX map_markers_entity_idx ON map_markers(entity_id);
