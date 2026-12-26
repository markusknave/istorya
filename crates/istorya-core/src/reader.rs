use crate::error::{IstoryaError, Result};
use crate::manuscript::Manuscript;
use crate::wiki;
use chrono::{DateTime, Utc};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderProfileView {
    pub id: String,
    pub name: String,
    pub canon_branch_id: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderFieldView {
    pub field_key: String,
    pub label: String,
    pub field_type: String,
    pub value: Option<Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderRelationshipView {
    pub id: String,
    pub from_entity_id: String,
    pub from_name: String,
    pub to_entity_id: String,
    pub to_name: String,
    pub kind: String,
    pub label: String,
    pub direction: String,
    pub description: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderEntityView {
    pub id: String,
    pub type_id: String,
    pub type_name: String,
    pub name: String,
    pub summary: String,
    pub aliases: Vec<String>,
    pub fields: Vec<ReaderFieldView>,
    pub relationships: Vec<ReaderRelationshipView>,
    pub references: Vec<ReaderReferenceView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderReferenceView {
    pub id: String,
    pub reference_type: String,
    pub target: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderSceneView {
    pub id: String,
    pub title: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderChapterView {
    pub id: String,
    pub title: String,
    pub order: i64,
    pub content: String,
    pub scenes: Vec<ReaderSceneView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderBookView {
    pub id: String,
    pub title: String,
    pub order: i64,
    pub chapters: Vec<ReaderChapterView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderView {
    pub profile: ReaderProfileView,
    pub books: Vec<ReaderBookView>,
    pub entities: Vec<ReaderEntityView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderBookmarkView {
    pub id: String,
    pub document_id: String,
    pub label: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderAnnotationView {
    pub id: String,
    pub document_id: String,
    pub quote: String,
    pub note: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpoilerDecisionView {
    pub subject_type: String,
    pub subject_id: String,
    pub label: String,
    pub visibility: String,
    pub visible: bool,
    pub manual: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderSearchResults {
    pub query: String,
    pub total: usize,
    pub hits: Vec<crate::index::SearchHit>,
    pub entities: Vec<ReaderEntityView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpoilerAuditView {
    pub id: String,
    pub profile_id: String,
    pub subject_type: String,
    pub subject_id: String,
    pub action: String,
    pub created_at: DateTime<Utc>,
}

pub(crate) fn manual_reveals(
    db: &Connection,
    profile_id: &str,
) -> Result<std::collections::HashMap<(String, String), bool>> {
    let mut statement = db.prepare(
        "SELECT subject_type, subject_id, revealed
         FROM manual_reveals WHERE profile_id = ?1",
    )?;
    let rows = statement.query_map(params![profile_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, i64>(2)? != 0,
        ))
    })?;
    let mut map = std::collections::HashMap::new();
    for row in rows {
        let (subject_type, subject_id, revealed) = row?;
        map.insert((subject_type, subject_id), revealed);
    }
    Ok(map)
}

fn condition_met(
    condition: &Value,
    revealed: &HashSet<String>,
    manual: &std::collections::HashMap<(String, String), bool>,
    subject_type: &str,
    subject_id: &str,
) -> bool {
    let Some(object) = condition.as_object() else {
        return false;
    };
    if object.is_empty() {
        return false;
    }
    if let Some(all) = object.get("all").and_then(Value::as_array) {
        return all
            .iter()
            .all(|value| condition_met(value, revealed, manual, subject_type, subject_id));
    }
    if let Some(any) = object.get("any").and_then(Value::as_array) {
        return any
            .iter()
            .any(|value| condition_met(value, revealed, manual, subject_type, subject_id));
    }
    if let Some(value) = object.get("not") {
        return !condition_met(value, revealed, manual, subject_type, subject_id);
    }
    for key in ["chapter", "scene", "book", "event"] {
        if let Some(value) = object.get(key).and_then(Value::as_str) {
            return revealed.contains(value);
        }
    }
    if object.get("manual").is_some() {
        return manual
            .get(&(subject_type.to_string(), subject_id.to_string()))
            .copied()
            .unwrap_or(false);
    }
    false
}

pub(crate) fn subject_visible(
    visibility: &str,
    reveal: &Value,
    subject_type: &str,
    subject_id: &str,
    revealed: &HashSet<String>,
    manual: &std::collections::HashMap<(String, String), bool>,
) -> bool {
    if let Some(value) = manual.get(&(subject_type.to_string(), subject_id.to_string())) {
        return *value;
    }
    match visibility {
        "public" => true,
        "progression_locked" | "custom" => {
            condition_met(reveal, revealed, manual, subject_type, subject_id)
        }
        _ => false,
    }
}

pub fn set_manual_reveal(
    db: &Connection,
    profile_id: &str,
    subject_type: &str,
    subject_id: &str,
    revealed: bool,
) -> Result<()> {
    get_profile(db, profile_id)?;
    if !matches!(
        subject_type,
        "entity" | "field" | "relationship" | "reference" | "marker" | "feature"
    ) {
        return Err(IstoryaError::invalid_input("unknown spoiler subject type"));
    }
    let now = Utc::now().to_rfc3339();
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO manual_reveals(profile_id, subject_type, subject_id, revealed, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(profile_id, subject_type, subject_id) DO UPDATE SET
           revealed = excluded.revealed, updated_at = excluded.updated_at",
        params![
            profile_id,
            subject_type,
            subject_id,
            i64::from(revealed),
            now
        ],
    )?;
    tx.execute(
        "INSERT INTO spoiler_audit(id, profile_id, subject_type, subject_id, action, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            uuid::Uuid::new_v4().to_string(),
            profile_id,
            subject_type,
            subject_id,
            if revealed { "reveal" } else { "conceal" },
            now
        ],
    )?;
    tx.commit()?;
    Ok(())
}

pub fn clear_manual_reveal(
    db: &Connection,
    profile_id: &str,
    subject_type: &str,
    subject_id: &str,
) -> Result<()> {
    get_profile(db, profile_id)?;
    let now = Utc::now().to_rfc3339();
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM manual_reveals
         WHERE profile_id = ?1 AND subject_type = ?2 AND subject_id = ?3",
        params![profile_id, subject_type, subject_id],
    )?;
    tx.execute(
        "INSERT INTO spoiler_audit(id, profile_id, subject_type, subject_id, action, created_at)
         VALUES (?1, ?2, ?3, ?4, 'revert', ?5)",
        params![
            uuid::Uuid::new_v4().to_string(),
            profile_id,
            subject_type,
            subject_id,
            now
        ],
    )?;
    tx.commit()?;
    Ok(())
}

pub fn audit(db: &Connection, profile_id: &str, limit: usize) -> Result<Vec<SpoilerAuditView>> {
    get_profile(db, profile_id)?;
    let mut statement = db.prepare(
        "SELECT id, profile_id, subject_type, subject_id, action, created_at
         FROM spoiler_audit WHERE profile_id = ?1
         ORDER BY created_at DESC LIMIT ?2",
    )?;
    let rows = statement.query_map(params![profile_id, limit.clamp(1, 200) as i64], |row| {
        let created_at: String = row.get(5)?;
        Ok(SpoilerAuditView {
            id: row.get(0)?,
            profile_id: row.get(1)?,
            subject_type: row.get(2)?,
            subject_id: row.get(3)?,
            action: row.get(4)?,
            created_at: DateTime::parse_from_rfc3339(&created_at)
                .map(|value| value.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        })
    })?;
    let mut entries = Vec::new();
    for row in rows {
        entries.push(row?);
    }
    Ok(entries)
}

fn profile_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ReaderProfileView> {
    let created_at: String = row.get(3)?;
    Ok(ReaderProfileView {
        id: row.get(0)?,
        name: row.get(1)?,
        canon_branch_id: row.get(2)?,
        created_at: DateTime::parse_from_rfc3339(&created_at)
            .map(|value| value.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
    })
}

pub fn list_profiles(db: &Connection) -> Result<Vec<ReaderProfileView>> {
    let mut statement = db.prepare(
        "SELECT id, name, canon_branch_id, created_at
         FROM reader_profiles ORDER BY created_at, name",
    )?;
    let rows = statement.query_map([], profile_from_row)?;
    let mut profiles = Vec::new();
    for row in rows {
        profiles.push(row?);
    }
    Ok(profiles)
}

pub fn get_profile(db: &Connection, profile_id: &str) -> Result<ReaderProfileView> {
    db.query_row(
        "SELECT id, name, canon_branch_id, created_at
         FROM reader_profiles WHERE id = ?1",
        params![profile_id],
        profile_from_row,
    )
    .optional()?
    .ok_or_else(|| IstoryaError::not_found("reader profile not found"))
}

pub fn create_profile(
    db: &Connection,
    name: &str,
    canon_branch_id: &str,
) -> Result<ReaderProfileView> {
    let name = name.trim();
    if name.is_empty() {
        return Err(IstoryaError::invalid_input("reader name cannot be empty"));
    }
    if name.chars().count() > 120 {
        return Err(IstoryaError::invalid_input("reader name is too long"));
    }
    let branch_exists: i64 = db.query_row(
        "SELECT count(*) FROM canon_branches WHERE id = ?1",
        params![canon_branch_id],
        |row| row.get(0),
    )?;
    if branch_exists == 0 {
        return Err(IstoryaError::not_found("canon branch not found"));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    db.execute(
        "INSERT INTO reader_profiles(id, name, canon_branch_id, created_at)
         VALUES (?1, ?2, ?3, ?4)",
        params![id, name, canon_branch_id, now],
    )?;
    get_profile(db, &id)
}

pub fn set_profile_branch(
    db: &Connection,
    profile_id: &str,
    canon_branch_id: &str,
) -> Result<ReaderProfileView> {
    get_profile(db, profile_id)?;
    let branch_exists: i64 = db.query_row(
        "SELECT count(*) FROM canon_branches WHERE id = ?1",
        params![canon_branch_id],
        |row| row.get(0),
    )?;
    if branch_exists == 0 {
        return Err(IstoryaError::not_found("canon branch not found"));
    }
    db.execute(
        "UPDATE reader_profiles SET canon_branch_id = ?1 WHERE id = ?2",
        params![canon_branch_id, profile_id],
    )?;
    get_profile(db, profile_id)
}

pub fn delete_profile(db: &Connection, profile_id: &str) -> Result<()> {
    get_profile(db, profile_id)?;
    let count: i64 = db.query_row("SELECT count(*) FROM reader_profiles", [], |row| row.get(0))?;
    if count <= 1 {
        return Err(IstoryaError::invalid_input(
            "a project must keep at least one reader profile",
        ));
    }
    db.execute(
        "DELETE FROM reader_profiles WHERE id = ?1",
        params![profile_id],
    )?;
    Ok(())
}

pub fn progression(db: &Connection, profile_id: &str) -> Result<Vec<String>> {
    get_profile(db, profile_id)?;
    let mut statement = db
        .prepare("SELECT chapter_id FROM progression WHERE profile_id = ?1 ORDER BY revealed_at")?;
    let rows = statement.query_map(params![profile_id], |row| row.get::<_, String>(0))?;
    let mut ids = Vec::new();
    for row in rows {
        ids.push(row?);
    }
    Ok(ids)
}

pub fn reset_progress(db: &Connection, profile_id: &str) -> Result<()> {
    get_profile(db, profile_id)?;
    db.execute(
        "DELETE FROM progression WHERE profile_id = ?1",
        params![profile_id],
    )?;
    Ok(())
}

/// Reveal a document and everything below it. Revealing a book marks every
/// chapter and scene in it; revealing a chapter marks its scenes.
pub fn reveal_document(db: &Connection, profile_id: &str, document_id: &str) -> Result<()> {
    get_profile(db, profile_id)?;
    let doc_type: Option<String> = db
        .query_row(
            "SELECT doc_type FROM manuscript_docs WHERE doc_id = ?1",
            params![document_id],
            |row| row.get(0),
        )
        .optional()?;
    let Some(doc_type) = doc_type else {
        return Err(IstoryaError::not_found("document not found"));
    };
    let now = Utc::now().to_rfc3339();
    let tx = db.unchecked_transaction()?;
    let mut ids = vec![document_id.to_string()];
    match doc_type.as_str() {
        "book" => {
            let mut statement =
                tx.prepare("SELECT doc_id FROM manuscript_docs WHERE book_id = ?1")?;
            let rows = statement.query_map(params![document_id], |row| row.get::<_, String>(0))?;
            for row in rows {
                ids.push(row?);
            }
            let mut statement = tx.prepare(
                "SELECT doc_id FROM manuscript_docs WHERE doc_type = 'scene' AND chapter_id IN
                 (SELECT doc_id FROM manuscript_docs WHERE book_id = ?1)",
            )?;
            let rows = statement.query_map(params![document_id], |row| row.get::<_, String>(0))?;
            for row in rows {
                ids.push(row?);
            }
        }
        "chapter" => {
            let mut statement =
                tx.prepare("SELECT doc_id FROM manuscript_docs WHERE chapter_id = ?1")?;
            let rows = statement.query_map(params![document_id], |row| row.get::<_, String>(0))?;
            for row in rows {
                ids.push(row?);
            }
        }
        _ => {}
    }
    for id in ids {
        tx.execute(
            "INSERT OR IGNORE INTO progression(profile_id, chapter_id, revealed_at)
             VALUES (?1, ?2, ?3)",
            params![profile_id, id, now],
        )?;
    }
    tx.commit()?;
    Ok(())
}

fn strip_hidden_links(content: &str, visible_ids: &HashSet<String>) -> String {
    let mut output = String::with_capacity(content.len());
    let mut cursor = 0;
    while let Some(offset) = content[cursor..].find("](istorya://entity/") {
        let position = cursor + offset;
        let Some(label_start) = content[..position].rfind('[') else {
            output.push_str(&content[cursor..position + 1]);
            cursor = position + 1;
            continue;
        };
        let Some(end_offset) = content[position..].find(')') else {
            break;
        };
        let end = position + end_offset;
        let id_start = position + "](istorya://entity/".len();
        let entity_id = &content[id_start..end];
        output.push_str(&content[cursor..label_start]);
        if visible_ids.contains(entity_id) {
            output.push_str(&content[label_start..=end]);
        } else {
            output.push_str(&content[label_start + 1..position]);
        }
        cursor = end + 1;
    }
    output.push_str(&content[cursor..]);
    output
}

pub fn advance(db: &Connection, profile_id: &str) -> Result<Option<String>> {
    get_profile(db, profile_id)?;
    let next: Option<String> = db
        .query_row(
            "SELECT d.doc_id
             FROM manuscript_docs d
             LEFT JOIN progression p
               ON p.chapter_id = d.doc_id AND p.profile_id = ?1
             WHERE d.doc_type = 'chapter' AND p.chapter_id IS NULL
             ORDER BY d.book_id, d.order_index, d.title
             LIMIT 1",
            params![profile_id],
            |row| row.get(0),
        )
        .optional()?;
    if let Some(document_id) = &next {
        reveal_document(db, profile_id, document_id)?;
    }
    Ok(next)
}

pub fn reader_view(
    db: &Connection,
    manuscript: &Manuscript,
    profile_id: &str,
) -> Result<ReaderView> {
    let profile = get_profile(db, profile_id)?;
    let revealed: HashSet<String> = progression(db, profile_id)?.into_iter().collect();
    let scan = manuscript.scan();

    let mut books = Vec::new();
    for book in scan.books {
        let mut chapters = Vec::new();
        for chapter in book.chapters {
            if !revealed.contains(&chapter.id) {
                continue;
            }
            let chapter_doc = manuscript.read(&chapter.id)?;
            let mut scenes = Vec::new();
            for scene in chapter.scenes {
                if !revealed.contains(&scene.id) {
                    continue;
                }
                let scene_doc = manuscript.read(&scene.id)?;
                scenes.push(ReaderSceneView {
                    id: scene.id,
                    title: scene.title,
                    content: scene_doc.content,
                });
            }
            chapters.push(ReaderChapterView {
                id: chapter.id,
                title: chapter.title,
                order: chapter.order,
                content: chapter_doc.content,
                scenes,
            });
        }
        if !chapters.is_empty() {
            books.push(ReaderBookView {
                id: book.id,
                title: book.title,
                order: book.order,
                chapters,
            });
        }
    }

    let manual = manual_reveals(db, profile_id)?;
    let visible_entities: Vec<wiki::EntitySummary> = wiki::list_entities(db, None)?
        .into_iter()
        .filter(|entity| {
            (entity.canon_branch_id.is_none()
                || entity.canon_branch_id.as_deref() == Some(&profile.canon_branch_id))
                && subject_visible(
                    &entity.visibility,
                    &entity.reveal,
                    "entity",
                    &entity.id,
                    &revealed,
                    &manual,
                )
        })
        .collect();
    let visible_ids: HashSet<String> = visible_entities
        .iter()
        .map(|entity| entity.id.clone())
        .collect();

    let mut entities = Vec::new();
    for summary in visible_entities {
        let detail = wiki::get_entity(db, &summary.id)?;
        let references: Vec<ReaderReferenceView> = detail
            .references
            .into_iter()
            .filter(|reference| {
                subject_visible(
                    &reference.visibility,
                    &reference.reveal,
                    "reference",
                    &reference.id,
                    &revealed,
                    &manual,
                )
            })
            .map(|reference| ReaderReferenceView {
                id: reference.id,
                reference_type: reference.reference_type,
                target: reference.target,
                label: reference.label,
            })
            .collect();
        let fields: Vec<ReaderFieldView> = detail
            .fields
            .into_iter()
            .filter(|field| {
                if field.visibility == "inherit" {
                    return true;
                }
                subject_visible(
                    &field.visibility,
                    &field.reveal,
                    "field",
                    &field.field_key,
                    &revealed,
                    &manual,
                )
            })
            .map(|field| ReaderFieldView {
                field_key: field.field_key,
                label: field.label,
                field_type: field.field_type,
                value: field.value,
            })
            .collect();
        let relationships: Vec<ReaderRelationshipView> = detail
            .relationships
            .into_iter()
            .filter(|relationship| {
                visible_ids.contains(&relationship.from_entity_id)
                    && visible_ids.contains(&relationship.to_entity_id)
                    && subject_visible(
                        &relationship.visibility,
                        &relationship.reveal,
                        "relationship",
                        &relationship.id,
                        &revealed,
                        &manual,
                    )
            })
            .map(|relationship| ReaderRelationshipView {
                id: relationship.id,
                from_entity_id: relationship.from_entity_id,
                from_name: relationship.from_name,
                to_entity_id: relationship.to_entity_id,
                to_name: relationship.to_name,
                kind: relationship.kind,
                label: relationship.label,
                direction: relationship.direction,
                description: relationship.description,
                start_date: relationship.start_date,
                end_date: relationship.end_date,
            })
            .collect();
        entities.push(ReaderEntityView {
            id: summary.id,
            type_id: summary.type_id,
            type_name: summary.type_name,
            name: summary.name,
            summary: summary.summary,
            aliases: summary.aliases,
            fields,
            relationships,
            references,
        });
    }

    for book in &mut books {
        for chapter in &mut book.chapters {
            chapter.content = strip_hidden_links(&chapter.content, &visible_ids);
            for scene in &mut chapter.scenes {
                scene.content = strip_hidden_links(&scene.content, &visible_ids);
            }
        }
    }

    Ok(ReaderView {
        profile,
        books,
        entities,
    })
}

pub fn reader_search(
    db: &Connection,
    manuscript: &Manuscript,
    profile_id: &str,
    query: &str,
    limit: usize,
) -> Result<ReaderSearchResults> {
    let revealed: HashSet<String> = progression(db, profile_id)?.into_iter().collect();
    let mut manuscript_results = crate::index::search(db, query, limit)?;
    manuscript_results
        .hits
        .retain(|hit| revealed.contains(&hit.doc_id));
    manuscript_results.total = manuscript_results.hits.len();
    let view = reader_view(db, manuscript, profile_id)?;
    let needle = query.trim().to_lowercase();
    let entities: Vec<ReaderEntityView> = view
        .entities
        .into_iter()
        .filter(|entity| {
            needle.is_empty()
                || entity.name.to_lowercase().contains(&needle)
                || entity.summary.to_lowercase().contains(&needle)
                || entity
                    .aliases
                    .iter()
                    .any(|alias| alias.to_lowercase().contains(&needle))
                || entity.fields.iter().any(|field| {
                    field
                        .value
                        .as_ref()
                        .map(|value| value.to_string().to_lowercase().contains(&needle))
                        .unwrap_or(false)
                })
                || entity.relationships.iter().any(|relationship| {
                    relationship.kind.to_lowercase().contains(&needle)
                        || relationship.label.to_lowercase().contains(&needle)
                        || relationship.description.to_lowercase().contains(&needle)
                })
        })
        .take(limit)
        .collect();
    let total = manuscript_results.hits.len() + entities.len();
    Ok(ReaderSearchResults {
        query: query.trim().to_string(),
        total,
        hits: manuscript_results.hits,
        entities,
    })
}

pub fn list_bookmarks(db: &Connection, profile_id: &str) -> Result<Vec<ReaderBookmarkView>> {
    get_profile(db, profile_id)?;
    let mut statement = db.prepare(
        "SELECT id, document_id, label, created_at FROM reader_bookmarks
         WHERE profile_id = ?1 ORDER BY created_at DESC",
    )?;
    let rows = statement.query_map(params![profile_id], |row| {
        let created_at: String = row.get(3)?;
        Ok(ReaderBookmarkView {
            id: row.get(0)?,
            document_id: row.get(1)?,
            label: row.get(2)?,
            created_at: DateTime::parse_from_rfc3339(&created_at)
                .map(|value| value.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        })
    })?;
    let mut entries = Vec::new();
    for row in rows {
        entries.push(row?);
    }
    Ok(entries)
}

pub fn add_bookmark(
    db: &Connection,
    profile_id: &str,
    document_id: &str,
    label: Option<&str>,
) -> Result<ReaderBookmarkView> {
    let revealed: HashSet<String> = progression(db, profile_id)?.into_iter().collect();
    if !revealed.contains(document_id) {
        return Err(IstoryaError::invalid_input(
            "only revealed documents can be bookmarked",
        ));
    }
    let label = label.unwrap_or("").trim();
    if label.chars().count() > 200 {
        return Err(IstoryaError::invalid_input("bookmark label is too long"));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    db.execute(
        "INSERT INTO reader_bookmarks(id, profile_id, document_id, label, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, profile_id, document_id, label, now],
    )?;
    Ok(ReaderBookmarkView {
        id,
        document_id: document_id.to_string(),
        label: label.to_string(),
        created_at: DateTime::parse_from_rfc3339(&now)
            .map(|value| value.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
    })
}

pub fn delete_bookmark(db: &Connection, bookmark_id: &str) -> Result<()> {
    let changed = db.execute(
        "DELETE FROM reader_bookmarks WHERE id = ?1",
        params![bookmark_id],
    )?;
    if changed == 0 {
        return Err(IstoryaError::not_found("bookmark not found"));
    }
    Ok(())
}

pub fn list_annotations(db: &Connection, profile_id: &str) -> Result<Vec<ReaderAnnotationView>> {
    get_profile(db, profile_id)?;
    let mut statement = db.prepare(
        "SELECT id, document_id, quote, note, created_at FROM reader_annotations
         WHERE profile_id = ?1 ORDER BY created_at DESC",
    )?;
    let rows = statement.query_map(params![profile_id], |row| {
        let created_at: String = row.get(4)?;
        Ok(ReaderAnnotationView {
            id: row.get(0)?,
            document_id: row.get(1)?,
            quote: row.get(2)?,
            note: row.get(3)?,
            created_at: DateTime::parse_from_rfc3339(&created_at)
                .map(|value| value.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        })
    })?;
    let mut entries = Vec::new();
    for row in rows {
        entries.push(row?);
    }
    Ok(entries)
}

pub fn add_annotation(
    db: &Connection,
    profile_id: &str,
    document_id: &str,
    quote: Option<&str>,
    note: &str,
) -> Result<ReaderAnnotationView> {
    let revealed: HashSet<String> = progression(db, profile_id)?.into_iter().collect();
    if !revealed.contains(document_id) {
        return Err(IstoryaError::invalid_input(
            "only revealed documents can be annotated",
        ));
    }
    let note = note.trim();
    if note.is_empty() {
        return Err(IstoryaError::invalid_input(
            "annotation note cannot be empty",
        ));
    }
    if note.chars().count() > 4_000 {
        return Err(IstoryaError::invalid_input("annotation note is too long"));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let quote = quote.unwrap_or("").trim();
    db.execute(
        "INSERT INTO reader_annotations(id, profile_id, document_id, quote, note, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, profile_id, document_id, quote, note, now],
    )?;
    Ok(ReaderAnnotationView {
        id,
        document_id: document_id.to_string(),
        quote: quote.to_string(),
        note: note.to_string(),
        created_at: DateTime::parse_from_rfc3339(&now)
            .map(|value| value.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
    })
}

pub fn delete_annotation(db: &Connection, annotation_id: &str) -> Result<()> {
    let changed = db.execute(
        "DELETE FROM reader_annotations WHERE id = ?1",
        params![annotation_id],
    )?;
    if changed == 0 {
        return Err(IstoryaError::not_found("annotation not found"));
    }
    Ok(())
}

pub fn spoiler_report(
    db: &Connection,
    profile_id: &str,
    limit: usize,
) -> Result<Vec<SpoilerDecisionView>> {
    let profile = get_profile(db, profile_id)?;
    let revealed: HashSet<String> = progression(db, profile_id)?.into_iter().collect();
    let manual = manual_reveals(db, profile_id)?;
    let visible_entity_ids: HashSet<String> = wiki::list_entities(db, None)?
        .into_iter()
        .filter(|summary| {
            (summary.canon_branch_id.is_none()
                || summary.canon_branch_id.as_deref() == Some(profile.canon_branch_id.as_str()))
                && subject_visible(
                    &summary.visibility,
                    &summary.reveal,
                    "entity",
                    &summary.id,
                    &revealed,
                    &manual,
                )
        })
        .map(|summary| summary.id)
        .collect();
    let mut report = Vec::new();
    for summary in wiki::list_entities(db, None)? {
        if let Some(branch) = &summary.canon_branch_id {
            if branch != &profile.canon_branch_id {
                report.push(SpoilerDecisionView {
                    subject_type: "entity".into(),
                    subject_id: summary.id,
                    label: summary.name,
                    visibility: summary.visibility,
                    visible: false,
                    manual: false,
                });
                continue;
            }
        }
        let manual_override = manual.contains_key(&("entity".into(), summary.id.clone()));
        report.push(SpoilerDecisionView {
            subject_type: "entity".into(),
            subject_id: summary.id.clone(),
            label: summary.name.clone(),
            visibility: summary.visibility.clone(),
            visible: subject_visible(
                &summary.visibility,
                &summary.reveal,
                "entity",
                &summary.id,
                &revealed,
                &manual,
            ),
            manual: manual_override,
        });
        if report.len() >= limit {
            return Ok(report);
        }
        if !summary.summary.trim().is_empty() {
            report.push(SpoilerDecisionView {
                subject_type: "summary".into(),
                subject_id: summary.id.clone(),
                label: format!("Summary: {}", summary.name),
                visibility: summary.visibility.clone(),
                visible: subject_visible(
                    &summary.visibility,
                    &summary.reveal,
                    "entity",
                    &summary.id,
                    &revealed,
                    &manual,
                ),
                manual: manual.contains_key(&("entity".into(), summary.id.clone())),
            });
            if report.len() >= limit {
                return Ok(report);
            }
        }
        if let Ok(detail) = wiki::get_entity(db, &summary.id) {
            for field in detail.fields {
                let manual_override =
                    manual.contains_key(&("field".into(), field.field_key.clone()));
                let visible = if field.visibility == "inherit" {
                    subject_visible(
                        &summary.visibility,
                        &summary.reveal,
                        "entity",
                        &summary.id,
                        &revealed,
                        &manual,
                    )
                } else {
                    subject_visible(
                        &field.visibility,
                        &field.reveal,
                        "field",
                        &field.field_key,
                        &revealed,
                        &manual,
                    )
                };
                report.push(SpoilerDecisionView {
                    subject_type: "field".into(),
                    subject_id: format!("{}:{}", summary.id, field.field_key),
                    label: field.label,
                    visibility: field.visibility,
                    visible,
                    manual: manual_override,
                });
                if report.len() >= limit {
                    return Ok(report);
                }
            }
            for reference in detail.references {
                let manual_override =
                    manual.contains_key(&("reference".into(), reference.id.clone()));
                report.push(SpoilerDecisionView {
                    subject_type: "reference".into(),
                    subject_id: reference.id.clone(),
                    label: reference.label.clone(),
                    visibility: reference.visibility.clone(),
                    visible: subject_visible(
                        &reference.visibility,
                        &reference.reveal,
                        "reference",
                        &reference.id,
                        &revealed,
                        &manual,
                    ),
                    manual: manual_override,
                });
                if report.len() >= limit {
                    return Ok(report);
                }
            }
            for relationship in detail.relationships {
                let manual_override =
                    manual.contains_key(&("relationship".into(), relationship.id.clone()));
                report.push(SpoilerDecisionView {
                    subject_type: "relationship".into(),
                    subject_id: relationship.id.clone(),
                    label: format!("{} → {}", relationship.from_name, relationship.to_name),
                    visibility: relationship.visibility.clone(),
                    visible: subject_visible(
                        &relationship.visibility,
                        &relationship.reveal,
                        "relationship",
                        &relationship.id,
                        &revealed,
                        &manual,
                    ),
                    manual: manual_override,
                });
                if report.len() >= limit {
                    return Ok(report);
                }
            }
        }
    }
    if let Ok(maps) = crate::map::list_maps(db) {
        for summary in maps {
            let Ok(map) = crate::map::get_map(db, &summary.id) else {
                continue;
            };
            let visible_layers: HashSet<&str> = map
                .layers
                .iter()
                .filter(|layer| layer.visible)
                .map(|layer| layer.id.as_str())
                .collect();
            for marker in &map.markers {
                let layer_visible = marker
                    .layer_id
                    .as_deref()
                    .map(|layer_id| visible_layers.contains(layer_id))
                    .unwrap_or(true);
                let entity_visible = marker
                    .entity_id
                    .as_deref()
                    .map(|entity_id| visible_entity_ids.contains(entity_id))
                    .unwrap_or(true);
                report.push(SpoilerDecisionView {
                    subject_type: "marker".into(),
                    subject_id: marker.id.clone(),
                    label: marker.label.clone(),
                    visibility: marker.visibility.clone(),
                    visible: layer_visible
                        && entity_visible
                        && subject_visible(
                            &marker.visibility,
                            &marker.reveal,
                            "marker",
                            &marker.id,
                            &revealed,
                            &manual,
                        ),
                    manual: manual.contains_key(&("marker".into(), marker.id.clone())),
                });
                if report.len() >= limit {
                    return Ok(report);
                }
            }
            for feature in &map.features {
                let layer_visible = feature
                    .layer_id
                    .as_deref()
                    .map(|layer_id| visible_layers.contains(layer_id))
                    .unwrap_or(true);
                report.push(SpoilerDecisionView {
                    subject_type: "feature".into(),
                    subject_id: feature.id.clone(),
                    label: feature.label.clone(),
                    visibility: feature.visibility.clone(),
                    visible: layer_visible
                        && subject_visible(
                            &feature.visibility,
                            &feature.reveal,
                            "feature",
                            &feature.id,
                            &revealed,
                            &manual,
                        ),
                    manual: manual.contains_key(&("feature".into(), feature.id.clone())),
                });
                if report.len() >= limit {
                    return Ok(report);
                }
            }
        }
    }
    if report.len() < limit {
        report.push(SpoilerDecisionView {
            subject_type: "reader_export".into(),
            subject_id: profile.id.clone(),
            label: "Reader exports (Markdown, HTML, EPUB, PDF)".into(),
            visibility: "reader_filtered".into(),
            visible: true,
            manual: false,
        });
    }
    if let Ok(mut statement) =
        db.prepare("SELECT id, title FROM ai_findings ORDER BY created_at DESC")
        && let Ok(rows) = statement.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
    {
        for row in rows.flatten() {
            if report.len() >= limit {
                return Ok(report);
            }
            report.push(SpoilerDecisionView {
                subject_type: "ai_output".into(),
                subject_id: row.0,
                label: row.1,
                visibility: "author_only".into(),
                visible: false,
                manual: false,
            });
        }
    }
    Ok(report)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressionImpactView {
    pub profile_id: String,
    pub profile_name: String,
    pub subject_type: String,
    pub subject_id: String,
    pub label: String,
    pub chapter_id: String,
    pub chapter_title: String,
    pub change: String,
    pub previous_position: i64,
    pub proposed_position: i64,
}

fn collect_condition_chapters(condition: &Value, chapters: &mut Vec<String>) {
    let Some(object) = condition.as_object() else {
        return;
    };
    if let Some(value) = object.get("chapter").and_then(Value::as_str)
        && !chapters.iter().any(|chapter| chapter == value)
    {
        chapters.push(value.to_string());
    }
    for key in ["all", "any"] {
        if let Some(values) = object.get(key).and_then(Value::as_array) {
            for value in values {
                collect_condition_chapters(value, chapters);
            }
        }
    }
    if let Some(value) = object.get("not") {
        collect_condition_chapters(value, chapters);
    }
}

fn condition_impact(
    condition: &Value,
    revealed: &HashSet<String>,
    affected: &std::collections::HashMap<String, (i64, i64, String)>,
    chapter_titles: &std::collections::HashMap<String, String>,
) -> Option<(String, String, String, i64, i64)> {
    let mut chapters = Vec::new();
    collect_condition_chapters(condition, &mut chapters);
    for chapter_id in chapters {
        if revealed.contains(&chapter_id) {
            continue;
        }
        if let Some((previous, proposed, change)) = affected.get(&chapter_id) {
            return Some((
                chapter_id.clone(),
                chapter_titles
                    .get(&chapter_id)
                    .cloned()
                    .unwrap_or_else(|| chapter_id.clone()),
                change.clone(),
                *previous,
                *proposed,
            ));
        }
    }
    None
}

#[allow(clippy::too_many_arguments)]
fn push_impact(
    report: &mut Vec<ProgressionImpactView>,
    profile: &ReaderProfileView,
    subject_type: &str,
    subject_id: &str,
    label: &str,
    condition: &Value,
    revealed: &HashSet<String>,
    affected: &std::collections::HashMap<String, (i64, i64, String)>,
    chapter_titles: &std::collections::HashMap<String, String>,
) {
    if let Some((chapter_id, chapter_title, change, previous, proposed)) =
        condition_impact(condition, revealed, affected, chapter_titles)
    {
        report.push(ProgressionImpactView {
            profile_id: profile.id.clone(),
            profile_name: profile.name.clone(),
            subject_type: subject_type.to_string(),
            subject_id: subject_id.to_string(),
            label: label.to_string(),
            chapter_id,
            chapter_title,
            change,
            previous_position: previous,
            proposed_position: proposed,
        });
    }
}

pub fn progression_impact_report(
    db: &Connection,
    manuscript: &Manuscript,
    proposed_order: &[String],
) -> Result<Vec<ProgressionImpactView>> {
    let scan = manuscript.scan();
    let current: Vec<(String, String)> = scan
        .books
        .iter()
        .flat_map(|book| {
            book.chapters
                .iter()
                .map(move |chapter| (chapter.id.clone(), chapter.title.clone()))
        })
        .collect();
    if current.is_empty() {
        return Ok(Vec::new());
    }
    let chapter_titles: std::collections::HashMap<String, String> =
        current.iter().cloned().collect();
    let current_ids: Vec<&str> = current.iter().map(|(id, _)| id.as_str()).collect();
    let mut proposed: Vec<String> = Vec::new();
    for id in proposed_order {
        if current_ids.iter().any(|current_id| *current_id == id)
            && !proposed.iter().any(|item| item == id)
        {
            proposed.push(id.clone());
        }
    }
    for (id, _) in &current {
        if !proposed.iter().any(|item| item == id) {
            proposed.push(id.clone());
        }
    }
    let previous_ranks: std::collections::HashMap<&str, i64> = current
        .iter()
        .enumerate()
        .map(|(index, (id, _))| (id.as_str(), index as i64 + 1))
        .collect();
    let proposed_ranks: std::collections::HashMap<&str, i64> = proposed
        .iter()
        .enumerate()
        .map(|(index, id)| (id.as_str(), index as i64 + 1))
        .collect();
    let affected: std::collections::HashMap<String, (i64, i64, String)> = current
        .iter()
        .filter_map(|(id, _)| {
            let previous = *previous_ranks.get(id.as_str())?;
            let next = *proposed_ranks.get(id.as_str())?;
            if previous == next {
                return None;
            }
            let change = if next < previous { "earlier" } else { "later" };
            Some((id.clone(), (previous, next, change.to_string())))
        })
        .collect();
    if affected.is_empty() {
        return Ok(Vec::new());
    }
    let profiles = list_profiles(db)?;
    let entities = wiki::list_entities(db, None)?;
    let maps = crate::map::list_maps(db)?;
    let mut report = Vec::new();
    for profile in &profiles {
        let revealed: HashSet<String> = progression(db, &profile.id)?.into_iter().collect();
        for entity in &entities {
            push_impact(
                &mut report,
                profile,
                "entity",
                &entity.id,
                &entity.name,
                &entity.reveal,
                &revealed,
                &affected,
                &chapter_titles,
            );
            if let Ok(detail) = wiki::get_entity(db, &entity.id) {
                for field in detail.fields {
                    if field.visibility != "inherit" {
                        push_impact(
                            &mut report,
                            profile,
                            "field",
                            &format!("{}:{}", entity.id, field.field_key),
                            &format!("{} / {}", entity.name, field.label),
                            &field.reveal,
                            &revealed,
                            &affected,
                            &chapter_titles,
                        );
                    }
                }
                for relationship in detail.relationships {
                    push_impact(
                        &mut report,
                        profile,
                        "relationship",
                        &relationship.id,
                        &format!("{} → {}", relationship.from_name, relationship.to_name),
                        &relationship.reveal,
                        &revealed,
                        &affected,
                        &chapter_titles,
                    );
                }
                for reference in detail.references {
                    push_impact(
                        &mut report,
                        profile,
                        "reference",
                        &reference.id,
                        &reference.label,
                        &reference.reveal,
                        &revealed,
                        &affected,
                        &chapter_titles,
                    );
                }
            }
        }
        for map_summary in &maps {
            let Ok(map) = crate::map::get_map(db, &map_summary.id) else {
                continue;
            };
            for marker in &map.markers {
                push_impact(
                    &mut report,
                    profile,
                    "marker",
                    &marker.id,
                    &marker.label,
                    &marker.reveal,
                    &revealed,
                    &affected,
                    &chapter_titles,
                );
            }
            for feature in &map.features {
                push_impact(
                    &mut report,
                    profile,
                    "feature",
                    &feature.id,
                    &feature.label,
                    &feature.reveal,
                    &revealed,
                    &affected,
                    &chapter_titles,
                );
            }
        }
    }
    report.sort_by(|left, right| {
        left.profile_name
            .cmp(&right.profile_name)
            .then(left.subject_type.cmp(&right.subject_type))
            .then(left.label.cmp(&right.label))
    });
    Ok(report)
}

pub fn export_markdown(
    db: &Connection,
    manuscript: &Manuscript,
    profile_id: &str,
) -> Result<String> {
    let view = reader_view(db, manuscript, profile_id)?;
    let mut output = format!("# {} — reader view\n\n", view.profile.name);
    for book in &view.books {
        output.push_str(&format!("# {}\n\n", book.title));
        for chapter in &book.chapters {
            output.push_str(&format!("## {}\n\n{}\n\n", chapter.title, chapter.content));
            for scene in &chapter.scenes {
                output.push_str(&format!("### {}\n\n{}\n\n", scene.title, scene.content));
            }
        }
    }
    if !view.entities.is_empty() {
        output.push_str("# Companion\n\n");
        for entity in &view.entities {
            output.push_str(&format!("## {} ({})\n\n", entity.name, entity.type_name));
            if !entity.summary.is_empty() {
                output.push_str(&format!("{}\n\n", entity.summary));
            }
            for field in &entity.fields {
                output.push_str(&format!(
                    "- {}: {}\n",
                    field.label,
                    field
                        .value
                        .as_ref()
                        .map(|value| value.to_string())
                        .unwrap_or_default()
                ));
            }
            for relationship in &entity.relationships {
                output.push_str(&format!(
                    "- {} → {} ({})\n",
                    relationship.from_name, relationship.to_name, relationship.kind
                ));
            }
            output.push('\n');
        }
    }
    Ok(output)
}
