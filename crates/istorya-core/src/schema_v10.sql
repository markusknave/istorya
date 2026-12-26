CREATE TABLE ai_jobs (
  id                 TEXT PRIMARY KEY,
  task               TEXT NOT NULL,
  prompt             TEXT NOT NULL,
  profile_id         TEXT NOT NULL REFERENCES reader_profiles(id) ON DELETE CASCADE,
  context_profile_id TEXT REFERENCES ai_context_profiles(id) ON DELETE SET NULL,
  status             TEXT NOT NULL CHECK (
                       status IN ('queued','running','completed','failed','cancelled')
                     ),
  finding_id         TEXT REFERENCES ai_findings(id) ON DELETE SET NULL,
  error              TEXT NOT NULL DEFAULT '',
  created_at         TEXT NOT NULL,
  started_at         TEXT,
  finished_at        TEXT
);
CREATE INDEX idx_ai_jobs_status ON ai_jobs(status, created_at);
