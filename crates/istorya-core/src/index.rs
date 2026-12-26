use crate::error::Result;
use crate::manuscript::{DocType, Document, count_words};
use crate::recovery::hash_content;
use chrono::{DateTime, Utc};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::collections::HashSet;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexReport {
    pub indexed: usize,
    pub unchanged: usize,
    pub removed: usize,
}

#[derive(Debug, Clone)]
pub struct DocumentContext {
    pub book_id: Option<String>,
    pub chapter_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub doc_id: String,
    pub doc_type: String,
    pub title: String,
    pub path: String,
    pub snippet: String,
    pub word_count: u32,
    pub updated_at: DateTime<Utc>,
    pub book_id: Option<String>,
    pub chapter_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileSearchHit {
    pub title: String,
    pub path: String,
    pub snippet: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResults {
    pub query: String,
    pub total: usize,
    pub hits: Vec<SearchHit>,
    pub files: Vec<FileSearchHit>,
}

fn type_name(doc_type: DocType) -> &'static str {
    match doc_type {
        DocType::Book => "book",
        DocType::Chapter => "chapter",
        DocType::Scene => "scene",
    }
}

/// Hash everything that affects search output. Unchanged documents skip the
/// write and the FTS triggers.
fn fingerprint(document: &Document, book_id: Option<&str>, chapter_id: Option<&str>) -> String {
    let payload = [
        document.id.as_str(),
        type_name(document.doc_type),
        book_id.unwrap_or(""),
        chapter_id.unwrap_or(""),
        document.title.as_str(),
        document.path.as_str(),
        &document.order.to_string(),
        &document.word_count.to_string(),
        document.content.as_str(),
    ]
    .join("\u{1f}");
    hash_content(&payload)
}

/// Insert or update one document. Returns true when the row changed.
pub fn upsert(
    db: &Connection,
    document: &Document,
    book_id: Option<&str>,
    chapter_id: Option<&str>,
) -> Result<bool> {
    let now = Utc::now().to_rfc3339();
    let changed = db.execute(
        "INSERT INTO manuscript_docs(
            doc_id, doc_type, book_id, chapter_id, title, path, order_index,
            word_count, updated_at, content, content_hash, fingerprint, indexed_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
         ON CONFLICT(doc_id) DO UPDATE SET
            doc_type = excluded.doc_type,
            book_id = excluded.book_id,
            chapter_id = excluded.chapter_id,
            title = excluded.title,
            path = excluded.path,
            order_index = excluded.order_index,
            word_count = excluded.word_count,
            updated_at = excluded.updated_at,
            content = excluded.content,
            content_hash = excluded.content_hash,
            fingerprint = excluded.fingerprint,
            indexed_at = excluded.indexed_at
         WHERE manuscript_docs.fingerprint <> excluded.fingerprint",
        params![
            document.id,
            type_name(document.doc_type),
            book_id,
            chapter_id,
            document.title,
            document.path,
            document.order,
            i64::from(count_words(&document.content)),
            document.updated_at.to_rfc3339(),
            document.content,
            hash_content(&document.content),
            fingerprint(document, book_id, chapter_id),
            now,
        ],
    )?;
    Ok(changed > 0)
}

pub fn remove(db: &Connection, document_id: &str) -> Result<bool> {
    let removed = db.execute(
        "DELETE FROM manuscript_docs WHERE doc_id = ?1",
        params![document_id],
    )?;
    Ok(removed > 0)
}

pub fn context(db: &Connection, document_id: &str) -> Result<Option<DocumentContext>> {
    let context = db
        .query_row(
            "SELECT book_id, chapter_id FROM manuscript_docs WHERE doc_id = ?1",
            params![document_id],
            |row| {
                Ok(DocumentContext {
                    book_id: row.get(0)?,
                    chapter_id: row.get(1)?,
                })
            },
        )
        .optional()?;
    Ok(context)
}

pub fn indexed_ids(db: &Connection) -> Result<HashSet<String>> {
    let mut statement = db.prepare("SELECT doc_id FROM manuscript_docs")?;
    let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
    let mut ids = HashSet::new();
    for row in rows {
        ids.insert(row?);
    }
    Ok(ids)
}

/// Pull a `type:book`, `type:chapter`, or `type:scene` filter out of a query.
pub(crate) fn type_filter(input: &str) -> (Option<String>, String) {
    let mut filter = None;
    let mut words = Vec::new();
    for word in input.split_whitespace() {
        if let Some(value) = word.strip_prefix("type:") {
            let normalized = value.to_ascii_lowercase();
            if matches!(normalized.as_str(), "book" | "chapter" | "scene") {
                filter = Some(normalized);
                continue;
            }
        }
        words.push(word);
    }
    (filter, words.join(" "))
}

fn query_terms(input: &str) -> Vec<String> {
    let mut terms = Vec::new();
    let mut current = String::new();
    let mut in_quote = false;
    for character in input.chars() {
        if character == '"' {
            in_quote = !in_quote;
            current.push(character);
        } else if character.is_whitespace() && !in_quote {
            if !current.is_empty() {
                terms.push(current.clone());
                current.clear();
            }
        } else {
            current.push(character);
        }
    }
    if !current.is_empty() {
        terms.push(current);
    }
    terms
}

fn fielded_parts(input: &str) -> (Vec<String>, String) {
    let mut parts = Vec::new();
    let mut words = Vec::new();
    for term in query_terms(input) {
        let Some((field, value)) = term.split_once(':') else {
            words.push(term);
            continue;
        };
        let field = field.to_ascii_lowercase();
        if !matches!(field.as_str(), "title" | "body") || value.is_empty() {
            words.push(term);
            continue;
        }
        let column = if field == "title" { "title" } else { "content" };
        if value.starts_with('"') && value.ends_with('"') && value.len() >= 2 {
            let phrase: Vec<&str> = value[1..value.len() - 1]
                .split(|character: char| !character.is_alphanumeric())
                .filter(|word| !word.is_empty())
                .collect();
            if !phrase.is_empty() {
                parts.push(format!("{column}:\"{}\"", phrase.join(" ")));
            }
            continue;
        }
        if value.contains('"') {
            words.push(term);
            continue;
        }
        for token in value
            .split(|character: char| !character.is_alphanumeric())
            .filter(|token| !token.is_empty())
        {
            parts.push(format!("{column}:\"{token}\"*"));
        }
    }
    (parts, words.join(" "))
}

fn plain_parts(input: &str) -> Vec<String> {
    let mut parts: Vec<String> = Vec::new();
    let mut rest = String::new();
    let mut phrase = String::new();
    let mut in_quote = false;
    for character in input.chars() {
        if character == '"' {
            if in_quote {
                let words: Vec<&str> = phrase
                    .split(|value: char| !value.is_alphanumeric())
                    .filter(|word| !word.is_empty())
                    .collect();
                if !words.is_empty() {
                    parts.push(format!("\"{}\"", words.join(" ")));
                }
                phrase.clear();
                in_quote = false;
            } else {
                in_quote = true;
            }
        } else if in_quote {
            phrase.push(character);
        } else {
            rest.push(character);
        }
    }
    if in_quote {
        rest.push(' ');
        rest.push_str(&phrase);
    }
    for token in rest
        .split(|character: char| !character.is_alphanumeric())
        .filter(|token| !token.is_empty())
    {
        parts.push(format!("\"{token}\"*"));
    }
    parts
}

/// Build a safe FTS5 query: up to eight alphanumeric tokens, each a quoted
/// prefix. Punctuation is removed so user input cannot inject MATCH syntax.
pub(crate) fn fts_query(input: &str) -> Option<String> {
    let (mut parts, rest) = fielded_parts(input);
    parts.extend(plain_parts(&rest));
    parts.truncate(8);
    if parts.is_empty() {
        None
    } else {
        Some(parts.join(" AND "))
    }
}

fn fallback_snippet(content: &str) -> String {
    let collapsed = content.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut snippet: String = collapsed.chars().take(180).collect();
    if collapsed.chars().count() > 180 {
        snippet.push('…');
    }
    snippet
}

pub fn search(db: &Connection, raw_query: &str, limit: usize) -> Result<SearchResults> {
    let query = raw_query.trim().to_string();
    let (type_filter, filtered_query) = type_filter(&query);
    let Some(match_query) = fts_query(&filtered_query) else {
        return Ok(SearchResults {
            query,
            total: 0,
            hits: Vec::new(),
            files: Vec::new(),
        });
    };
    let limit = limit.clamp(1, 100) as i64;
    let total: i64 = db.query_row(
        "SELECT count(*)
         FROM manuscript_fts
         JOIN manuscript_docs d ON d.rowid = manuscript_fts.rowid
         WHERE manuscript_fts MATCH ?1
           AND (?2 IS NULL OR d.doc_type = ?2)",
        params![match_query, type_filter],
        |row| row.get(0),
    )?;

    let mut statement = db.prepare(
        "SELECT d.doc_id, d.doc_type, d.title, d.path, d.word_count, d.updated_at,
                d.book_id, d.chapter_id,
                snippet(manuscript_fts, 1, '', '', '…', 24) AS snippet,
                d.content
         FROM manuscript_fts
         JOIN manuscript_docs d ON d.rowid = manuscript_fts.rowid
         WHERE manuscript_fts MATCH ?1
           AND (?3 IS NULL OR d.doc_type = ?3)
         ORDER BY bm25(manuscript_fts)
         LIMIT ?2",
    )?;
    let rows = statement.query_map(params![match_query, limit, type_filter], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, String>(3)?,
            row.get::<_, u32>(4)?,
            row.get::<_, String>(5)?,
            row.get::<_, Option<String>>(6)?,
            row.get::<_, Option<String>>(7)?,
            row.get::<_, String>(8)?,
            row.get::<_, String>(9)?,
        ))
    })?;

    let mut hits = Vec::new();
    for row in rows {
        let (
            doc_id,
            doc_type,
            title,
            path,
            word_count,
            updated_at,
            book_id,
            chapter_id,
            snippet,
            content,
        ) = row?;
        let Ok(updated_at) = DateTime::parse_from_rfc3339(&updated_at) else {
            continue;
        };
        let snippet = if snippet.trim().is_empty() {
            fallback_snippet(&content)
        } else {
            snippet.trim().to_string()
        };
        hits.push(SearchHit {
            doc_id,
            doc_type,
            title,
            path,
            snippet,
            word_count,
            updated_at: updated_at.with_timezone(&Utc),
            book_id,
            chapter_id,
        });
    }

    Ok(SearchResults {
        query,
        total: total.max(0) as usize,
        hits,
        files: Vec::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn query_splits_punctuation_and_limits_tokens() {
        assert_eq!(
            fts_query("salt road").as_deref(),
            Some("\"salt\"* AND \"road\"*")
        );
        assert_eq!(
            fts_query("salt-road!").as_deref(),
            Some("\"salt\"* AND \"road\"*")
        );
        assert_eq!(fts_query("***").as_deref(), None);
        assert_eq!(fts_query("").as_deref(), None);
        assert_eq!(
            fts_query("a b c d e f g h i j").as_deref(),
            Some(
                "\"a\"* AND \"b\"* AND \"c\"* AND \"d\"* AND \"e\"* AND \"f\"* AND \"g\"* AND \"h\"*"
            )
        );
        assert_eq!(fts_query("\"salt road\"").as_deref(), Some("\"salt road\""));
        assert_eq!(
            fts_query("salt \"red road\"!").as_deref(),
            Some("\"red road\" AND \"salt\"*")
        );
        assert_eq!(fts_query("\"salt").as_deref(), Some("\"salt\"*"));
        assert_eq!(
            fts_query("title:\"salt road\"").as_deref(),
            Some("title:\"salt road\"")
        );
        assert_eq!(
            fts_query("body:\"salt road\" maps").as_deref(),
            Some("content:\"salt road\" AND \"maps\"*")
        );
    }

    #[test]
    fn extracts_supported_type_filters() {
        assert_eq!(
            type_filter("type:scene maps salt"),
            (Some("scene".to_string()), "maps salt".to_string())
        );
        assert_eq!(
            type_filter("type:unknown maps"),
            (None, "type:unknown maps".to_string())
        );
        assert_eq!(type_filter("maps"), (None, "maps".to_string()));
    }

    #[test]
    fn fallback_snippet_collapses_whitespace() {
        assert_eq!(fallback_snippet("one\n two   three"), "one two three");
        assert!(fallback_snippet(&"word ".repeat(100)).ends_with('…'));
    }
}
