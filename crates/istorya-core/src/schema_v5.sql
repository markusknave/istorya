CREATE TABLE entity_mentions (
  id           TEXT PRIMARY KEY,
  entity_id    TEXT NOT NULL REFERENCES wiki_entities(id) ON DELETE CASCADE,
  document_id  TEXT NOT NULL REFERENCES manuscript_docs(doc_id) ON DELETE CASCADE,
  surface      TEXT NOT NULL,
  start_offset INTEGER NOT NULL,
  end_offset   INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'accepted'
               CHECK (status IN ('accepted','suggested','rejected')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE(document_id, entity_id, start_offset, end_offset)
);
CREATE INDEX idx_entity_mentions_entity
  ON entity_mentions(entity_id, status);
CREATE INDEX idx_entity_mentions_document
  ON entity_mentions(document_id);
