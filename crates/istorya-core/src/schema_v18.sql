ALTER TABLE map_layers ADD COLUMN blend_mode TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE map_layers ADD COLUMN group_name TEXT NOT NULL DEFAULT '';
