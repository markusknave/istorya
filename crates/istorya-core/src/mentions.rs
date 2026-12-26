use crate::error::{IstoryaError, Result};
use chrono::{DateTime, Utc};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use uuid::Uuid;

const STATUSES: &[&str] = &["accepted", "suggested", "rejected"];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MentionView {
    pub id: String,
    pub entity_id: String,
    pub document_id: String,
    pub document_title: String,
    pub surface: String,
    pub start_offset: i64,
    pub end_offset: i64,
    pub status: String,
    pub snippet: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
struct Candidate {
    entity_id: String,
    name: String,
}

#[derive(Debug)]
struct ExistingMention {
    id: String,
    status: String,
    created_at: String,
}

struct DocumentRow {
    content: String,
}

fn entity_candidates(db: &Connection) -> Result<Vec<Candidate>> {
    let mut candidates = Vec::new();
    let mut statement = db.prepare("SELECT id, name FROM wiki_entities")?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    for row in rows {
        let (entity_id, name) = row?;
        candidates.push(Candidate { entity_id, name });
    }
    let mut statement = db.prepare("SELECT entity_id, alias FROM entity_aliases")?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    for row in rows {
        let (entity_id, alias) = row?;
        candidates.push(Candidate {
            entity_id,
            name: alias,
        });
    }
    Ok(candidates)
}

fn is_word(character: char) -> bool {
    character.is_alphanumeric() || character == '_' || character == '-' || character == '\''
}

fn on_word_boundary(text: &str, start: usize, end: usize) -> bool {
    let before = text
        .get(..start)
        .and_then(|value| value.chars().next_back());
    let after = text.get(end..).and_then(|value| value.chars().next());
    !before.map(is_word).unwrap_or(false) && !after.map(is_word).unwrap_or(false)
}

fn spans_for(content: &str, candidates: &[Candidate]) -> Vec<(usize, usize, BTreeSet<String>)> {
    let lower = content.to_lowercase();
    let mut groups: BTreeMap<(usize, usize), BTreeSet<String>> = BTreeMap::new();
    for candidate in candidates {
        let needle = candidate.name.to_lowercase();
        if needle.chars().count() < 2 {
            continue;
        }
        let mut from = 0;
        while from < lower.len() {
            let Some(relative) = lower[from..].find(&needle) else {
                break;
            };
            let start = from + relative;
            let end = start + needle.len();
            if on_word_boundary(&lower, start, end) {
                groups
                    .entry((start, end))
                    .or_default()
                    .insert(candidate.entity_id.clone());
            }
            from = end.max(from + 1);
        }
    }

    let mut spans: Vec<_> = groups.into_iter().collect();
    spans.sort_by(|a, b| a.0.0.cmp(&b.0.0).then(b.0.1.cmp(&a.0.1)));
    let mut selected = Vec::new();
    let mut last_end = 0;
    for ((start, end), entities) in spans {
        if start < last_end {
            continue;
        }
        selected.push((start, end, entities));
        last_end = end;
    }
    selected
}

fn existing_mentions(
    db: &Connection,
    document_id: &str,
) -> Result<HashMap<(String, i64, i64), ExistingMention>> {
    let mut statement = db.prepare(
        "SELECT id, entity_id, start_offset, end_offset, status, created_at
         FROM entity_mentions WHERE document_id = ?1",
    )?;
    let rows = statement.query_map(params![document_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, i64>(2)?,
            row.get::<_, i64>(3)?,
            row.get::<_, String>(4)?,
            row.get::<_, String>(5)?,
        ))
    })?;
    let mut existing = HashMap::new();
    for row in rows {
        let (id, entity_id, start, end, status, created_at) = row?;
        existing.insert(
            (entity_id, start, end),
            ExistingMention {
                id,
                status,
                created_at,
            },
        );
    }
    Ok(existing)
}

fn rebuild_document_with_candidates(
    db: &Connection,
    document_id: &str,
    candidates: &[Candidate],
) -> Result<()> {
    let document: Option<DocumentRow> = db
        .query_row(
            "SELECT content FROM manuscript_docs WHERE doc_id = ?1",
            params![document_id],
            |row| {
                Ok(DocumentRow {
                    content: row.get(0)?,
                })
            },
        )
        .optional()?;
    let Some(document) = document else {
        db.execute(
            "DELETE FROM entity_mentions WHERE document_id = ?1",
            params![document_id],
        )?;
        return Ok(());
    };

    let existing = existing_mentions(db, document_id)?;
    let spans = spans_for(&document.content, candidates);
    let now = Utc::now().to_rfc3339();
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM entity_mentions WHERE document_id = ?1",
        params![document_id],
    )?;
    for (start, end, entities) in spans {
        let surface = document
            .content
            .get(start..end)
            .unwrap_or_default()
            .to_string();
        let suggested = entities.len() > 1;
        for entity_id in entities {
            let key = (entity_id.clone(), start as i64, end as i64);
            let previous = existing.get(&key);
            let id = previous
                .map(|mention| mention.id.clone())
                .unwrap_or_else(|| Uuid::new_v4().to_string());
            let status = previous
                .map(|mention| mention.status.clone())
                .unwrap_or_else(|| {
                    if suggested {
                        "suggested".into()
                    } else {
                        "accepted".into()
                    }
                });
            let created_at = previous
                .map(|mention| mention.created_at.clone())
                .unwrap_or_else(|| now.clone());
            tx.execute(
                "INSERT INTO entity_mentions(
                   id, entity_id, document_id, surface, start_offset, end_offset,
                   status, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    id,
                    entity_id,
                    document_id,
                    surface,
                    start as i64,
                    end as i64,
                    status,
                    created_at,
                    now
                ],
            )?;
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn rebuild_document(db: &Connection, document_id: &str) -> Result<()> {
    let candidates = entity_candidates(db)?;
    rebuild_document_with_candidates(db, document_id, &candidates)
}

pub fn rebuild_all(db: &Connection) -> Result<()> {
    let candidates = entity_candidates(db)?;
    let mut statement = db.prepare("SELECT doc_id FROM manuscript_docs")?;
    let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
    let mut ids = Vec::new();
    for row in rows {
        ids.push(row?);
    }
    for document_id in ids {
        rebuild_document_with_candidates(db, &document_id, &candidates)?;
    }
    Ok(())
}

fn snippet(content: &str, start: usize, end: usize) -> String {
    let chars: Vec<char> = content.chars().collect();
    let start_chars = content
        .get(..start)
        .map(|value| value.chars().count())
        .unwrap_or(0);
    let end_chars = content
        .get(..end)
        .map(|value| value.chars().count())
        .unwrap_or(start_chars);
    let from = start_chars.saturating_sub(60);
    let to = (end_chars + 120).min(chars.len());
    let text: String = chars[from..to].iter().collect();
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut result = collapsed;
    if from > 0 {
        result.insert(0, '…');
    }
    if to < chars.len() {
        result.push('…');
    }
    result
}

fn get_mention(db: &Connection, mention_id: &str) -> Result<MentionView> {
    let row = db
        .query_row(
            "SELECT m.id, m.entity_id, m.document_id, d.title, m.surface,
                    m.start_offset, m.end_offset, m.status, m.created_at, d.content
             FROM entity_mentions m
             JOIN manuscript_docs d ON d.doc_id = m.document_id
             WHERE m.id = ?1",
            params![mention_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, i64>(5)?,
                    row.get::<_, i64>(6)?,
                    row.get::<_, String>(7)?,
                    row.get::<_, String>(8)?,
                    row.get::<_, String>(9)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| IstoryaError::not_found("mention not found"))?;
    let (
        id,
        entity_id,
        document_id,
        document_title,
        surface,
        start,
        end,
        status,
        created_at,
        content,
    ) = row;
    let created_at = DateTime::parse_from_rfc3339(&created_at)
        .map_err(|error| IstoryaError::invalid_project(error.to_string()))?
        .with_timezone(&Utc);
    Ok(MentionView {
        id,
        entity_id,
        document_id,
        document_title,
        surface,
        start_offset: start,
        end_offset: end,
        status,
        snippet: snippet(&content, start as usize, end as usize),
        created_at,
    })
}

pub fn list_mentions(db: &Connection, entity_id: &str) -> Result<Vec<MentionView>> {
    let mut statement = db.prepare(
        "SELECT id FROM entity_mentions
         WHERE entity_id = ?1
         ORDER BY CASE status
                    WHEN 'accepted' THEN 0
                    WHEN 'suggested' THEN 1
                    ELSE 2
                  END,
                  start_offset",
    )?;
    let rows = statement.query_map(params![entity_id], |row| row.get::<_, String>(0))?;
    let mut mentions = Vec::new();
    for row in rows {
        mentions.push(get_mention(db, &row?)?);
    }
    Ok(mentions)
}

pub fn set_status(db: &Connection, mention_id: &str, status: &str) -> Result<MentionView> {
    if !STATUSES.contains(&status) {
        return Err(IstoryaError::invalid_input("unknown mention status"));
    }
    let now = Utc::now().to_rfc3339();
    let changed = db.execute(
        "UPDATE entity_mentions SET status = ?1, updated_at = ?2 WHERE id = ?3",
        params![status, now, mention_id],
    )?;
    if changed == 0 {
        return Err(IstoryaError::not_found("mention not found"));
    }
    get_mention(db, mention_id)
}
