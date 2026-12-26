CREATE TABLE backup_policy (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  interval_minutes INTEGER NOT NULL DEFAULT 0,
  retention_days INTEGER NOT NULL DEFAULT 30,
  last_backup_at TEXT,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO backup_policy(
  id, interval_minutes, retention_days, last_backup_at, updated_at
) VALUES (
  1, 0, 30, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')
);
