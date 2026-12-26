CREATE TABLE ai_permissions (
  capability TEXT PRIMARY KEY,
  allowed    INTEGER NOT NULL DEFAULT 1 CHECK (allowed IN (0,1))
);
