CREATE TABLE manuscript_docs (
  doc_id      TEXT PRIMARY KEY,
  doc_type    TEXT NOT NULL CHECK (doc_type IN ('book','chapter','scene')),
  book_id     TEXT,
  chapter_id  TEXT,
  title       TEXT NOT NULL,
  path        TEXT NOT NULL,
  order_index INTEGER NOT NULL,
  word_count  INTEGER NOT NULL,
  updated_at  TEXT NOT NULL,
  content     TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  indexed_at  TEXT NOT NULL
);

CREATE INDEX idx_manuscript_docs_type ON manuscript_docs(doc_type);
CREATE INDEX idx_manuscript_docs_book ON manuscript_docs(book_id);
CREATE INDEX idx_manuscript_docs_chapter ON manuscript_docs(chapter_id);

CREATE VIRTUAL TABLE manuscript_fts USING fts5(
  title,
  content,
  content='manuscript_docs',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER manuscript_docs_ai AFTER INSERT ON manuscript_docs BEGIN
  INSERT INTO manuscript_fts(rowid, title, content)
  VALUES (new.rowid, new.title, new.content);
END;

CREATE TRIGGER manuscript_docs_ad AFTER DELETE ON manuscript_docs BEGIN
  INSERT INTO manuscript_fts(manuscript_fts, rowid, title, content)
  VALUES ('delete', old.rowid, old.title, old.content);
END;

CREATE TRIGGER manuscript_docs_au AFTER UPDATE ON manuscript_docs BEGIN
  INSERT INTO manuscript_fts(manuscript_fts, rowid, title, content)
  VALUES ('delete', old.rowid, old.title, old.content);
  INSERT INTO manuscript_fts(rowid, title, content)
  VALUES (new.rowid, new.title, new.content);
END;
