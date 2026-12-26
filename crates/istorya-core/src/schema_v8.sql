CREATE TABLE ai_runtimes (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('ollama','lm_studio','llama_cpp')),
  endpoint   TEXT NOT NULL,
  label      TEXT NOT NULL,
  enabled    INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE ai_models (
  id           TEXT PRIMARY KEY,
  runtime_id   TEXT NOT NULL REFERENCES ai_runtimes(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  display_name TEXT NOT NULL,
  context_size INTEGER,
  created_at   TEXT NOT NULL,
  UNIQUE(runtime_id, name)
);

CREATE TABLE ai_assignments (
  task       TEXT PRIMARY KEY,
  model_id   TEXT REFERENCES ai_models(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE ai_findings (
  id         TEXT PRIMARY KEY,
  assistant  TEXT NOT NULL,
  severity   TEXT NOT NULL CHECK (severity IN ('info','warning','error')),
  confidence REAL NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('open','accepted','rejected','dismissed','postponed')),
  title      TEXT NOT NULL,
  detail     TEXT NOT NULL,
  source     TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_ai_findings_status ON ai_findings(status, created_at DESC);

CREATE TABLE ai_schedule (
  id               TEXT PRIMARY KEY,
  mode             TEXT NOT NULL,
  interval_seconds INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT NOT NULL
);
