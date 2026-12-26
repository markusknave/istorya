use crate::error::{IstoryaError, Result};
use chrono::{DateTime, Utc};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

const VISIBILITIES: &[&str] = &[
    "public",
    "progression_locked",
    "author_only",
    "hidden",
    "custom",
];

const FIELD_TYPES: &[&str] = &[
    "text",
    "rich_text",
    "number",
    "date",
    "boolean",
    "dropdown",
    "multiselect",
    "entity_ref",
    "attachment",
    "url",
    "list",
    "table",
];

const MAX_NAME: usize = 200;
const MAX_DESCRIPTION: usize = 8_000;
const MAX_ALIASES: usize = 100;
const MAX_TARGET: usize = 2_048;
const REFERENCE_TYPES: &[&str] = &["document", "url", "note", "passage"];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldDefinition {
    pub id: String,
    pub template_id: String,
    pub field_key: String,
    pub label: String,
    pub field_type: String,
    pub required: bool,
    pub default_value: Option<Value>,
    pub options: Vec<String>,
    pub validation: Value,
    pub reveal: Value,
    pub section: String,
    pub sort_order: i64,
    pub visibility: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntityType {
    pub id: String,
    pub name: String,
    pub description: String,
    pub icon: Option<String>,
    pub color: Option<String>,
    pub is_builtin: bool,
    pub template_id: Option<String>,
    pub sort_order: i64,
    pub fields: Vec<FieldDefinition>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntitySummary {
    pub id: String,
    pub type_id: String,
    pub type_name: String,
    pub name: String,
    pub summary: String,
    pub aliases: Vec<String>,
    pub visibility: String,
    pub canon_branch_id: Option<String>,
    pub reveal: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntityField {
    pub field_id: Option<String>,
    pub field_key: String,
    pub label: String,
    pub field_type: String,
    pub section: String,
    pub value: Option<Value>,
    pub visibility: String,
    pub reveal: Value,
    pub custom: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelationshipView {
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
    pub visibility: String,
    pub canon_branch_id: Option<String>,
    pub reveal: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntityReferenceView {
    pub id: String,
    pub reference_type: String,
    pub target: String,
    pub label: String,
    pub visibility: String,
    pub reveal: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WikiSearchHit {
    pub entity_id: String,
    pub type_id: String,
    pub type_name: String,
    pub name: String,
    pub summary: String,
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WikiSearchResults {
    pub query: String,
    pub total: usize,
    pub hits: Vec<WikiSearchHit>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntityDetail {
    pub id: String,
    pub type_id: String,
    pub type_name: String,
    pub name: String,
    pub summary: String,
    pub aliases: Vec<String>,
    pub visibility: String,
    pub canon_branch_id: Option<String>,
    pub reveal: Value,
    pub template_id: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub fields: Vec<EntityField>,
    pub relationships: Vec<RelationshipView>,
    pub references: Vec<EntityReferenceView>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewFieldInput {
    pub field_key: String,
    pub label: String,
    pub field_type: String,
    pub required: Option<bool>,
    pub default_value: Option<Value>,
    pub options: Option<Vec<String>>,
    pub section: Option<String>,
    pub sort_order: Option<i64>,
    pub visibility: Option<String>,
    pub validation: Option<Value>,
    pub reveal: Option<Value>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewEntityTypeInput {
    pub name: String,
    pub description: Option<String>,
    pub parent_template_id: Option<String>,
    pub fields: Option<Vec<NewFieldInput>>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FieldValueInput {
    pub field_key: String,
    pub value: Option<Value>,
    pub visibility: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewEntityInput {
    pub type_id: String,
    pub name: String,
    pub summary: Option<String>,
    pub aliases: Option<Vec<String>>,
    pub visibility: Option<String>,
    pub fields: Option<Vec<FieldValueInput>>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateEntityInput {
    pub name: Option<String>,
    pub summary: Option<String>,
    pub aliases: Option<Vec<String>>,
    pub visibility: Option<String>,
    pub canon_branch_id: Option<String>,
    pub reveal: Option<Value>,
    pub fields: Option<Vec<FieldValueInput>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewRelationshipInput {
    pub from_entity_id: String,
    pub to_entity_id: String,
    pub kind: String,
    pub label: Option<String>,
    pub direction: Option<String>,
    pub description: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub visibility: Option<String>,
    pub canon_branch_id: Option<String>,
    pub reveal: Option<Value>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateRelationshipInput {
    pub kind: Option<String>,
    pub label: Option<String>,
    pub direction: Option<String>,
    pub description: Option<String>,
    pub visibility: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub canon_branch_id: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DeleteEntityOptions {
    pub link_policy: Option<String>,
    pub replacement_entity_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewEntityReferenceInput {
    pub entity_id: String,
    pub reference_type: String,
    pub target: String,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateEntityTypeInput {
    pub name: Option<String>,
    pub description: Option<String>,
}

fn now() -> DateTime<Utc> {
    Utc::now()
}

fn clean_name(value: &str, field: &str) -> Result<String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(IstoryaError::invalid_input(format!(
            "{field} cannot be empty"
        )));
    }
    if value.chars().count() > MAX_NAME {
        return Err(IstoryaError::invalid_input(format!(
            "{field} cannot exceed {MAX_NAME} characters"
        )));
    }
    if value.contains(['\n', '\r']) {
        return Err(IstoryaError::invalid_input(format!(
            "{field} cannot contain line breaks"
        )));
    }
    Ok(value.to_string())
}

fn clean_optional(value: Option<String>, field: &str) -> Result<String> {
    let value = value.unwrap_or_default();
    let value = value.trim().to_string();
    if value.chars().count() > MAX_DESCRIPTION {
        return Err(IstoryaError::invalid_input(format!("{field} is too long")));
    }
    Ok(value)
}

fn clean_target(value: &str, field: &str) -> Result<String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(IstoryaError::invalid_input(format!(
            "{field} cannot be empty"
        )));
    }
    if value.chars().count() > MAX_TARGET {
        return Err(IstoryaError::invalid_input(format!("{field} is too long")));
    }
    if value.contains(['\n', '\r']) {
        return Err(IstoryaError::invalid_input(format!(
            "{field} cannot contain line breaks"
        )));
    }
    Ok(value.to_string())
}

fn validate_visibility(value: &str) -> Result<()> {
    if VISIBILITIES.contains(&value) {
        Ok(())
    } else {
        Err(IstoryaError::invalid_input(format!(
            "unknown visibility {value}"
        )))
    }
}

fn clean_aliases(aliases: Vec<String>) -> Result<Vec<String>> {
    if aliases.len() > MAX_ALIASES {
        return Err(IstoryaError::invalid_input(format!(
            "an entity cannot have more than {MAX_ALIASES} aliases"
        )));
    }
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    for alias in aliases {
        let alias = alias.trim().to_string();
        if alias.is_empty() {
            continue;
        }
        if alias.chars().count() > MAX_NAME {
            return Err(IstoryaError::invalid_input("an alias is too long"));
        }
        let normalized = alias.to_lowercase();
        if seen.insert(normalized) {
            result.push(alias);
        }
    }
    Ok(result)
}

fn validate_field_visibility(value: &str) -> Result<()> {
    if value == "inherit" {
        Ok(())
    } else {
        validate_visibility(value)
    }
}

fn validate_field_type(value: &str) -> Result<()> {
    if FIELD_TYPES.contains(&value) {
        Ok(())
    } else {
        Err(IstoryaError::invalid_input(format!(
            "unknown field type {value}"
        )))
    }
}

fn row_to_field(row: &rusqlite::Row<'_>) -> rusqlite::Result<FieldDefinition> {
    let default_json: Option<String> = row.get("default_json")?;
    let options_json: String = row.get("options_json")?;
    let validation_json: String = row.get("validation_json")?;
    let reveal_json: String = row.get("reveal_json")?;
    Ok(FieldDefinition {
        id: row.get("id")?,
        template_id: row.get("template_id")?,
        field_key: row.get("field_key")?,
        label: row.get("label")?,
        field_type: row.get("field_type")?,
        required: row.get::<_, i64>("required")? != 0,
        default_value: default_json.and_then(|text| serde_json::from_str(&text).ok()),
        options: serde_json::from_str(&options_json).unwrap_or_default(),
        validation: serde_json::from_str(&validation_json)
            .unwrap_or(Value::Object(Default::default())),
        reveal: serde_json::from_str(&reveal_json).unwrap_or(Value::Object(Default::default())),
        section: row.get("section")?,
        sort_order: row.get("sort_order")?,
        visibility: row.get("visibility")?,
    })
}

fn fields_for_template(db: &Connection, template_id: &str) -> Result<Vec<FieldDefinition>> {
    let mut statement = db.prepare(
        "SELECT id, template_id, field_key, label, field_type, required, default_json,
                options_json, validation_json, reveal_json, section, sort_order, visibility
         FROM entity_field_defs WHERE template_id = ?1
         ORDER BY sort_order, label COLLATE NOCASE",
    )?;
    let rows = statement.query_map(params![template_id], row_to_field)?;
    let mut fields = Vec::new();
    for row in rows {
        fields.push(row?);
    }
    Ok(fields)
}

/// Resolve fields from the template and its parents. A child field with the same
/// key replaces the inherited definition.
fn template_fields(db: &Connection, template_id: Option<&str>) -> Result<Vec<FieldDefinition>> {
    let Some(mut current) = template_id.map(str::to_string) else {
        return Ok(Vec::new());
    };
    let mut chain = Vec::new();
    let mut seen = HashSet::new();
    loop {
        if !seen.insert(current.clone()) {
            break;
        }
        let id = current.clone();
        chain.push(id.clone());
        let parent = db
            .query_row(
                "SELECT parent_template_id FROM entity_templates WHERE id = ?1",
                params![id],
                |row| row.get::<_, Option<String>>(0),
            )
            .optional()?
            .flatten();
        let Some(parent) = parent else {
            break;
        };
        current = parent;
    }

    let mut merged: HashMap<String, FieldDefinition> = HashMap::new();
    for id in chain.iter().rev() {
        for field in fields_for_template(db, id)? {
            merged.insert(field.field_key.clone(), field);
        }
    }
    let mut fields: Vec<FieldDefinition> = merged.into_values().collect();
    fields.sort_by(|a, b| {
        a.sort_order
            .cmp(&b.sort_order)
            .then(a.section.cmp(&b.section))
            .then(a.label.cmp(&b.label))
    });
    Ok(fields)
}

fn entity_type_by_id(db: &Connection, id: &str) -> Result<EntityType> {
    let mut entity_type = db
        .query_row(
            "SELECT id, name, description, icon, color, is_builtin, template_id, sort_order
             FROM wiki_entity_types WHERE id = ?1",
            params![id],
            |row| {
                Ok(EntityType {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    description: row.get(2)?,
                    icon: row.get(3)?,
                    color: row.get(4)?,
                    is_builtin: row.get::<_, i64>(5)? != 0,
                    template_id: row.get(6)?,
                    sort_order: row.get(7)?,
                    fields: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| IstoryaError::not_found("entity type not found"))?;
    entity_type.fields = template_fields(db, entity_type.template_id.as_deref())?;
    Ok(entity_type)
}

pub fn list_entity_types(db: &Connection) -> Result<Vec<EntityType>> {
    let mut statement = db.prepare(
        "SELECT id, name, description, icon, color, is_builtin, template_id, sort_order
         FROM wiki_entity_types ORDER BY sort_order, name COLLATE NOCASE",
    )?;
    let rows = statement.query_map([], |row| {
        Ok(EntityType {
            id: row.get(0)?,
            name: row.get(1)?,
            description: row.get(2)?,
            icon: row.get(3)?,
            color: row.get(4)?,
            is_builtin: row.get::<_, i64>(5)? != 0,
            template_id: row.get(6)?,
            sort_order: row.get(7)?,
            fields: Vec::new(),
        })
    })?;
    let mut types = Vec::new();
    for row in rows {
        let mut entity_type = row?;
        entity_type.fields = template_fields(db, entity_type.template_id.as_deref())?;
        types.push(entity_type);
    }
    Ok(types)
}

fn insert_field(
    db: &Connection,
    template_id: &str,
    input: &NewFieldInput,
    index: i64,
) -> Result<()> {
    let field_key = clean_name(&input.field_key, "field key")?;
    if !field_key
        .chars()
        .all(|character| character.is_alphanumeric() || character == '_' || character == '-')
    {
        return Err(IstoryaError::invalid_input(
            "field keys may contain letters, digits, underscores, and hyphens",
        ));
    }
    let label = clean_name(&input.label, "field label")?;
    validate_field_type(&input.field_type)?;
    let visibility = input.visibility.clone().unwrap_or_else(|| "inherit".into());
    validate_field_visibility(&visibility)?;
    let options = input.options.clone().unwrap_or_default();
    let section = input.section.clone().unwrap_or_default();
    let sort_order = input.sort_order.unwrap_or(index * 10);
    let now = now().to_rfc3339();
    db.execute(
        "INSERT INTO entity_field_defs(
           id, template_id, field_key, label, field_type, required, default_json,
           options_json, validation_json, reveal_json, section, sort_order, visibility,
           created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14)",
        params![
            Uuid::new_v4().to_string(),
            template_id,
            field_key,
            label,
            input.field_type,
            i64::from(input.required.unwrap_or(false)),
            input
                .default_value
                .as_ref()
                .map(serde_json::to_string)
                .transpose()?,
            serde_json::to_string(&options)?,
            serde_json::to_string(
                &input
                    .validation
                    .clone()
                    .unwrap_or_else(|| serde_json::json!({})),
            )?,
            serde_json::to_string(
                &input
                    .reveal
                    .clone()
                    .unwrap_or_else(|| serde_json::json!({})),
            )?,
            section,
            sort_order,
            visibility,
            now,
        ],
    )?;
    Ok(())
}

pub fn create_entity_type(db: &Connection, input: &NewEntityTypeInput) -> Result<EntityType> {
    let name = clean_name(&input.name, "entity type name")?;
    let description = clean_optional(input.description.clone(), "description")?;
    let duplicate: i64 = db.query_row(
        "SELECT count(*) FROM wiki_entity_types WHERE name = ?1 COLLATE NOCASE",
        params![name],
        |row| row.get(0),
    )?;
    if duplicate > 0 {
        return Err(IstoryaError::invalid_input(
            "an entity type with that name already exists",
        ));
    }
    let template_id = Uuid::new_v4().to_string();
    let type_id = Uuid::new_v4().to_string();
    let now = now().to_rfc3339();
    let sort_order: i64 = db.query_row(
        "SELECT COALESCE(MAX(sort_order), 0) + 10 FROM wiki_entity_types",
        [],
        |row| row.get(0),
    )?;

    let tx = db.unchecked_transaction()?;
    if let Some(parent) = input.parent_template_id.as_deref() {
        let exists: i64 = tx.query_row(
            "SELECT count(*) FROM entity_templates WHERE id = ?1",
            params![parent],
            |row| row.get(0),
        )?;
        if exists == 0 {
            return Err(IstoryaError::not_found("parent template not found"));
        }
    }
    tx.execute(
        "INSERT INTO entity_templates(id, name, description, parent_template_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
        params![
            template_id,
            format!("{name} fields"),
            description,
            input.parent_template_id,
            now
        ],
    )?;
    tx.execute(
        "INSERT INTO wiki_entity_types(
           id, name, description, is_builtin, template_id, sort_order,
           created_at, updated_at, schema_json
         ) VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?6, '{}')",
        params![type_id, name, description, template_id, sort_order, now],
    )?;
    if let Some(fields) = &input.fields {
        for (index, field) in fields.iter().enumerate() {
            insert_field(&tx, &template_id, field, index as i64 + 1)?;
        }
    }
    tx.commit()?;
    entity_type_by_id(db, &type_id)
}

pub fn update_entity_type(
    db: &Connection,
    type_id: &str,
    input: &UpdateEntityTypeInput,
) -> Result<EntityType> {
    let current = entity_type_by_id(db, type_id)?;
    let name = match input.name.clone() {
        Some(value) => clean_name(&value, "entity type name")?,
        None => current.name.clone(),
    };
    let description = match input.description.clone() {
        Some(value) => clean_optional(Some(value), "description")?,
        None => current.description.clone(),
    };
    let duplicate: i64 = db.query_row(
        "SELECT count(*) FROM wiki_entity_types WHERE name = ?1 COLLATE NOCASE AND id <> ?2",
        params![name, type_id],
        |row| row.get(0),
    )?;
    if duplicate > 0 {
        return Err(IstoryaError::invalid_input(
            "an entity type with that name already exists",
        ));
    }
    let now = now().to_rfc3339();
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "UPDATE wiki_entity_types SET name = ?1, description = ?2, updated_at = ?3
         WHERE id = ?4",
        params![name, description, now, type_id],
    )?;
    rebuild_type_entities_search(&tx, type_id)?;
    tx.commit()?;
    entity_type_by_id(db, type_id)
}

fn ensure_type_template(db: &Connection, entity_type: &EntityType) -> Result<String> {
    if let Some(template_id) = &entity_type.template_id {
        return Ok(template_id.clone());
    }
    let template_id = Uuid::new_v4().to_string();
    let now = now().to_rfc3339();
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO entity_templates(id, name, description, parent_template_id, created_at, updated_at)
         VALUES (?1, ?2, '', NULL, ?3, ?3)",
        params![template_id, format!("{} fields", entity_type.name), now],
    )?;
    tx.execute(
        "UPDATE wiki_entity_types SET template_id = ?1, updated_at = ?2 WHERE id = ?3",
        params![template_id, now, entity_type.id],
    )?;
    tx.commit()?;
    Ok(template_id)
}

fn direct_field(db: &Connection, template_id: &str, field_id: &str) -> Result<FieldDefinition> {
    db.query_row(
        "SELECT id, template_id, field_key, label, field_type, required, default_json,
                options_json, validation_json, reveal_json, section, sort_order, visibility
         FROM entity_field_defs WHERE id = ?1 AND template_id = ?2",
        params![field_id, template_id],
        row_to_field,
    )
    .optional()?
    .ok_or_else(|| IstoryaError::not_found("field definition not found"))
}

fn next_field_order(db: &Connection, template_id: &str) -> Result<i64> {
    Ok(db.query_row(
        "SELECT COALESCE(MAX(sort_order), 0) + 10 FROM entity_field_defs WHERE template_id = ?1",
        params![template_id],
        |row| row.get(0),
    )?)
}

pub fn create_entity_field(
    db: &Connection,
    type_id: &str,
    input: &NewFieldInput,
) -> Result<EntityType> {
    let entity_type = entity_type_by_id(db, type_id)?;
    let template_id = ensure_type_template(db, &entity_type)?;
    let field_key = clean_name(&input.field_key, "field key")?;
    let duplicate: i64 = db.query_row(
        "SELECT count(*) FROM entity_field_defs WHERE template_id = ?1 AND field_key = ?2",
        params![template_id, field_key],
        |row| row.get(0),
    )?;
    if duplicate > 0 {
        return Err(IstoryaError::invalid_input(
            "a field with that key already exists",
        ));
    }
    let mut field = input.clone();
    if field.sort_order.is_none() {
        field.sort_order = Some(next_field_order(db, &template_id)?);
    }
    let tx = db.unchecked_transaction()?;
    insert_field(&tx, &template_id, &field, 0)?;
    rebuild_type_entities_search(&tx, type_id)?;
    tx.commit()?;
    entity_type_by_id(db, type_id)
}

pub fn update_entity_field(
    db: &Connection,
    type_id: &str,
    field_id: &str,
    input: &NewFieldInput,
) -> Result<EntityType> {
    let entity_type = entity_type_by_id(db, type_id)?;
    let template_id = entity_type
        .template_id
        .as_deref()
        .ok_or_else(|| IstoryaError::not_found("field definition not found"))?;
    let direct = db
        .query_row(
            "SELECT id, template_id, field_key, label, field_type, required, default_json,
                    options_json, validation_json, reveal_json, section, sort_order, visibility
             FROM entity_field_defs WHERE id = ?1 AND template_id = ?2",
            params![field_id, template_id],
            row_to_field,
        )
        .optional()?;
    let inherited = direct.is_none();
    let current = match direct {
        Some(field) => field,
        None => template_fields(db, Some(template_id))?
            .into_iter()
            .find(|field| field.id == field_id)
            .ok_or_else(|| IstoryaError::not_found("field definition not found"))?,
    };
    let field_key = clean_name(&input.field_key, "field key")?;
    if field_key != current.field_key {
        return Err(IstoryaError::invalid_input(
            "field keys cannot be changed after creation",
        ));
    }
    if !field_key
        .chars()
        .all(|character| character.is_alphanumeric() || character == '_' || character == '-')
    {
        return Err(IstoryaError::invalid_input(
            "field keys may contain letters, digits, underscores, and hyphens",
        ));
    }
    let label = clean_name(&input.label, "field label")?;
    validate_field_type(&input.field_type)?;
    let visibility = input.visibility.clone().unwrap_or_else(|| "inherit".into());
    validate_field_visibility(&visibility)?;
    let options = input.options.clone().unwrap_or_default();
    let section = input.section.clone().unwrap_or_default();
    let sort_order = input.sort_order.unwrap_or(current.sort_order);
    let now = now().to_rfc3339();
    let tx = db.unchecked_transaction()?;
    if inherited {
        let mut override_input = input.clone();
        override_input.field_key = current.field_key.clone();
        override_input.sort_order = Some(sort_order);
        insert_field(&tx, template_id, &override_input, sort_order / 10)?;
    } else {
        tx.execute(
            "UPDATE entity_field_defs
             SET label = ?1, field_type = ?2, required = ?3, default_json = ?4,
                 options_json = ?5, validation_json = ?6, reveal_json = ?7,
                 section = ?8, sort_order = ?9, visibility = ?10,
                 updated_at = ?11
             WHERE id = ?12 AND template_id = ?13",
            params![
                label,
                input.field_type,
                i64::from(input.required.unwrap_or(false)),
                input
                    .default_value
                    .as_ref()
                    .map(serde_json::to_string)
                    .transpose()?,
                serde_json::to_string(&options)?,
                serde_json::to_string(
                    &input
                        .validation
                        .clone()
                        .unwrap_or_else(|| serde_json::json!({})),
                )?,
                serde_json::to_string(
                    &input
                        .reveal
                        .clone()
                        .unwrap_or_else(|| serde_json::json!({})),
                )?,
                section,
                sort_order,
                visibility,
                now,
                field_id,
                template_id,
            ],
        )?;
    }
    rebuild_type_entities_search(&tx, type_id)?;
    tx.commit()?;
    entity_type_by_id(db, type_id)
}

pub fn delete_entity(db: &Connection, entity_id: &str) -> Result<()> {
    let exists: Option<String> = db
        .query_row(
            "SELECT name FROM wiki_entities WHERE id = ?1",
            params![entity_id],
            |row| row.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(IstoryaError::not_found("entity not found"));
    }
    let related: Vec<String> = {
        let mut statement = db.prepare(
            "SELECT DISTINCT CASE WHEN from_entity_id = ?1 THEN to_entity_id ELSE from_entity_id END
             FROM relationships
             WHERE from_entity_id = ?1 OR to_entity_id = ?1",
        )?;
        let rows = statement.query_map(params![entity_id], |row| row.get(0))?;
        rows.collect::<std::result::Result<Vec<_>, _>>()?
    };
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM wiki_entities WHERE id = ?1",
        params![entity_id],
    )?;
    tx.execute(
        "DELETE FROM wiki_fts WHERE entity_id = ?1",
        params![entity_id],
    )?;
    for related_id in &related {
        rebuild_wiki_search(&tx, related_id)?;
    }
    tx.commit()?;
    crate::mentions::rebuild_all(db)?;
    Ok(())
}

pub fn delete_entity_field(db: &Connection, type_id: &str, field_id: &str) -> Result<EntityType> {
    let entity_type = entity_type_by_id(db, type_id)?;
    let template_id = entity_type
        .template_id
        .as_deref()
        .ok_or_else(|| IstoryaError::not_found("field definition not found"))?;
    let current = direct_field(db, template_id, field_id)?;
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM wiki_fields
         WHERE field_key = ?1 AND entity_id IN (
           SELECT id FROM wiki_entities WHERE type_id = ?2
         )",
        params![current.field_key, type_id],
    )?;
    tx.execute(
        "DELETE FROM entity_field_defs WHERE id = ?1 AND template_id = ?2",
        params![field_id, template_id],
    )?;
    rebuild_type_entities_search(&tx, type_id)?;
    tx.commit()?;
    entity_type_by_id(db, type_id)
}

fn insert_aliases(db: &Connection, entity_id: &str, aliases: &[String]) -> Result<()> {
    for alias in aliases {
        db.execute(
            "INSERT OR IGNORE INTO entity_aliases(entity_id, alias, normalized)
             VALUES (?1, ?2, ?3)",
            params![entity_id, alias, alias.to_lowercase()],
        )?;
    }
    Ok(())
}

fn aliases_for_entity(db: &Connection, entity_id: &str) -> Result<Vec<String>> {
    let mut statement =
        db.prepare("SELECT alias FROM entity_aliases WHERE entity_id = ?1 ORDER BY alias")?;
    let rows = statement.query_map(params![entity_id], |row| row.get::<_, String>(0))?;
    let mut aliases = Vec::new();
    for row in rows {
        aliases.push(row?);
    }
    Ok(aliases)
}

pub fn list_entities(db: &Connection, type_id: Option<&str>) -> Result<Vec<EntitySummary>> {
    let mut statement = db.prepare(
        "SELECT e.id, e.type_id, t.name, e.name, e.summary, e.visibility,
                e.created_at, e.updated_at, e.canon_branch_id, e.reveal_json
         FROM wiki_entities e
         JOIN wiki_entity_types t ON t.id = e.type_id
         WHERE (?1 IS NULL OR e.type_id = ?1)
         ORDER BY e.name COLLATE NOCASE",
    )?;
    let rows = statement.query_map(params![type_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, String>(3)?,
            row.get::<_, String>(4)?,
            row.get::<_, String>(5)?,
            row.get::<_, String>(6)?,
            row.get::<_, String>(7)?,
            row.get::<_, Option<String>>(8)?,
            row.get::<_, String>(9)?,
        ))
    })?;
    let mut entities = Vec::new();
    for row in rows {
        let (
            id,
            type_id,
            type_name,
            name,
            summary,
            visibility,
            created_at,
            updated_at,
            canon_branch_id,
            reveal_json,
        ) = row?;
        let Ok(updated_at) = DateTime::parse_from_rfc3339(&updated_at) else {
            continue;
        };
        let Ok(created_at) = DateTime::parse_from_rfc3339(&created_at) else {
            continue;
        };
        let aliases = aliases_for_entity(db, &id)?;
        entities.push(EntitySummary {
            id,
            type_id,
            type_name,
            name,
            summary,
            aliases,
            visibility,
            canon_branch_id,
            reveal: serde_json::from_str(&reveal_json).unwrap_or_else(|_| serde_json::json!({})),
            created_at: created_at.with_timezone(&Utc),
            updated_at: updated_at.with_timezone(&Utc),
        });
    }
    Ok(entities)
}

fn field_value_type(value: &Value) -> &'static str {
    match value {
        Value::Number(_) => "number",
        Value::Bool(_) => "boolean",
        Value::Array(_) => "list",
        _ => "text",
    }
}

pub fn get_entity(db: &Connection, entity_id: &str) -> Result<EntityDetail> {
    let row = db
        .query_row(
            "SELECT e.id, e.type_id, t.name, e.name, e.summary, e.visibility,
                    e.created_at, e.updated_at, e.canon_branch_id, e.reveal_json,
                    COALESCE(e.template_id, t.template_id)
             FROM wiki_entities e
             JOIN wiki_entity_types t ON t.id = e.type_id
             WHERE e.id = ?1",
            params![entity_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                    row.get::<_, String>(7)?,
                    row.get::<_, Option<String>>(8)?,
                    row.get::<_, String>(9)?,
                    row.get::<_, Option<String>>(10)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| IstoryaError::not_found("entity not found"))?;
    let (
        id,
        type_id,
        type_name,
        name,
        summary,
        visibility,
        created_at,
        updated_at,
        canon_branch_id,
        reveal_json,
        template_id,
    ) = row;
    let created_at = DateTime::parse_from_rfc3339(&created_at)
        .map_err(|error| IstoryaError::invalid_project(error.to_string()))?
        .with_timezone(&Utc);
    let updated_at = DateTime::parse_from_rfc3339(&updated_at)
        .map_err(|error| IstoryaError::invalid_project(error.to_string()))?
        .with_timezone(&Utc);

    let definitions = template_fields(db, template_id.as_deref())?;
    let mut statement = db.prepare(
        "SELECT field_key, value_json, visibility, field_def_id
         FROM wiki_fields WHERE entity_id = ?1",
    )?;
    let rows = statement.query_map(params![entity_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, Option<String>>(2)?,
            row.get::<_, Option<String>>(3)?,
        ))
    })?;
    let mut values = HashMap::new();
    for row in rows {
        let (key, text, value_visibility, field_def_id) = row?;
        let value: Value = serde_json::from_str(&text)?;
        values.insert(key, (value, value_visibility, field_def_id));
    }

    let mut fields = Vec::new();
    for definition in &definitions {
        let stored = values.remove(&definition.field_key);
        fields.push(EntityField {
            field_id: Some(definition.id.clone()),
            field_key: definition.field_key.clone(),
            label: definition.label.clone(),
            field_type: definition.field_type.clone(),
            section: definition.section.clone(),
            value: stored
                .as_ref()
                .map(|(value, _, _)| value.clone())
                .or_else(|| definition.default_value.clone()),
            visibility: stored
                .and_then(|(_, visibility, _)| visibility)
                .unwrap_or_else(|| definition.visibility.clone()),
            reveal: definition.reveal.clone(),
            custom: false,
        });
    }
    let mut custom: Vec<(String, Value, Option<String>)> = values
        .into_iter()
        .map(|(key, (value, visibility, _))| (key, value, visibility))
        .collect();
    custom.sort_by(|a, b| a.0.cmp(&b.0));
    for (key, value, visibility) in custom {
        fields.push(EntityField {
            field_id: None,
            field_key: key.clone(),
            label: key,
            field_type: field_value_type(&value).to_string(),
            section: "Custom".into(),
            value: Some(value),
            visibility: visibility.unwrap_or_else(|| "inherit".into()),
            reveal: serde_json::json!({}),
            custom: true,
        });
    }

    let relationships = list_relationships(db, Some(entity_id))?;
    let references = list_references(db, entity_id)?;

    Ok(EntityDetail {
        id,
        type_id,
        type_name,
        name,
        summary,
        aliases: aliases_for_entity(db, entity_id)?,
        visibility,
        canon_branch_id,
        reveal: serde_json::from_str(&reveal_json).unwrap_or_else(|_| serde_json::json!({})),
        template_id,
        created_at,
        updated_at,
        fields,
        relationships,
        references,
    })
}

fn validate_field_value(definition: &FieldDefinition, value: &Value) -> Result<()> {
    let empty = value.is_null() || value.as_str().is_some_and(|text| text.trim().is_empty());
    if definition.required && empty && definition.default_value.is_none() {
        return Err(IstoryaError::invalid_input(format!(
            "{} is required",
            definition.label
        )));
    }
    if let Some(text) = value.as_str() {
        if let Some(min) = definition
            .validation
            .get("minLength")
            .and_then(Value::as_u64)
        {
            if text.chars().count() < min as usize {
                return Err(IstoryaError::invalid_input(format!(
                    "{} is shorter than {min} characters",
                    definition.label
                )));
            }
        }
        if let Some(max) = definition
            .validation
            .get("maxLength")
            .and_then(Value::as_u64)
        {
            if text.chars().count() > max as usize {
                return Err(IstoryaError::invalid_input(format!(
                    "{} is longer than {max} characters",
                    definition.label
                )));
            }
        }
    }
    if let Some(number) = value.as_f64() {
        if let Some(min) = definition.validation.get("min").and_then(Value::as_f64) {
            if number < min {
                return Err(IstoryaError::invalid_input(format!(
                    "{} is below {min}",
                    definition.label
                )));
            }
        }
        if let Some(max) = definition.validation.get("max").and_then(Value::as_f64) {
            if number > max {
                return Err(IstoryaError::invalid_input(format!(
                    "{} is above {max}",
                    definition.label
                )));
            }
        }
    }
    Ok(())
}

fn set_field_values(
    db: &Connection,
    entity_id: &str,
    fields: &[FieldValueInput],
    definitions: &[FieldDefinition],
) -> Result<()> {
    let now = now().to_rfc3339();
    for field in fields {
        let key = clean_name(&field.field_key, "field key")?;
        let visibility = field.visibility.clone();
        if let Some(visibility) = &visibility {
            validate_field_visibility(visibility)?;
        }
        if let Some(value) = &field.value {
            let definition = definitions.iter().find(|item| item.field_key == key);
            if let Some(definition) = definition {
                validate_field_value(definition, value)?;
            }
            db.execute(
                "INSERT INTO wiki_fields(
                   entity_id, field_key, value_json, visibility, field_def_id, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(entity_id, field_key) DO UPDATE SET
                   value_json = excluded.value_json,
                   visibility = excluded.visibility,
                   field_def_id = excluded.field_def_id,
                   updated_at = excluded.updated_at",
                params![
                    entity_id,
                    key,
                    serde_json::to_string(value)?,
                    visibility,
                    definition.map(|item| item.id.clone()),
                    now
                ],
            )?;
        } else {
            db.execute(
                "DELETE FROM wiki_fields WHERE entity_id = ?1 AND field_key = ?2",
                params![entity_id, key],
            )?;
        }
    }
    Ok(())
}

pub fn create_entity(db: &Connection, input: &NewEntityInput) -> Result<EntityDetail> {
    let name = clean_name(&input.name, "entity name")?;
    let summary = clean_optional(input.summary.clone(), "summary")?;
    let visibility = input.visibility.clone().unwrap_or_else(|| "public".into());
    validate_visibility(&visibility)?;
    let aliases = clean_aliases(input.aliases.clone().unwrap_or_default())?;
    let entity_type = entity_type_by_id(db, &input.type_id)?;
    let entity_id = Uuid::new_v4().to_string();
    let now = now().to_rfc3339();

    let tx = db.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO wiki_entities(
           id, type_id, name, canon_branch_id, visibility, created_at, updated_at,
           summary, template_id
         ) VALUES (?1, ?2, ?3, NULL, ?4, ?5, ?5, ?6, NULL)",
        params![entity_id, entity_type.id, name, visibility, now, summary],
    )?;
    insert_aliases(&tx, &entity_id, &aliases)?;
    if let Some(fields) = &input.fields {
        set_field_values(&tx, &entity_id, fields, &entity_type.fields)?;
    }
    rebuild_wiki_search(&tx, &entity_id)?;
    tx.commit()?;
    crate::mentions::rebuild_all(db)?;
    get_entity(db, &entity_id)
}

pub fn update_entity(
    db: &Connection,
    entity_id: &str,
    input: &UpdateEntityInput,
) -> Result<EntityDetail> {
    let current = get_entity(db, entity_id)?;
    let name = match input.name.clone() {
        Some(value) => clean_name(&value, "entity name")?,
        None => current.name.clone(),
    };
    let summary = match input.summary.clone() {
        Some(value) => clean_optional(Some(value), "summary")?,
        None => current.summary.clone(),
    };
    let visibility = input
        .visibility
        .clone()
        .unwrap_or_else(|| current.visibility.clone());
    validate_visibility(&visibility)?;
    let aliases = match &input.aliases {
        Some(values) => Some(clean_aliases(values.clone())?),
        None => None,
    };
    let canon_branch_id = input
        .canon_branch_id
        .clone()
        .or_else(|| current.canon_branch_id.clone());
    let reveal = input.reveal.clone().unwrap_or(current.reveal.clone());
    if !reveal.is_object() {
        return Err(IstoryaError::invalid_input(
            "reveal conditions must be a JSON object",
        ));
    }
    let now = now().to_rfc3339();

    let tx = db.unchecked_transaction()?;
    tx.execute(
        "UPDATE wiki_entities SET name = ?1, summary = ?2, visibility = ?3,
                canon_branch_id = ?4, reveal_json = ?5, updated_at = ?6
         WHERE id = ?7",
        params![
            name,
            summary,
            visibility,
            canon_branch_id,
            serde_json::to_string(&reveal)
                .map_err(|_| IstoryaError::invalid_input("invalid reveal conditions"))?,
            now,
            entity_id
        ],
    )?;
    if let Some(aliases) = &aliases {
        tx.execute(
            "DELETE FROM entity_aliases WHERE entity_id = ?1",
            params![entity_id],
        )?;
        insert_aliases(&tx, entity_id, aliases)?;
    }
    if let Some(fields) = &input.fields {
        let definitions = template_fields(db, current.template_id.as_deref())?;
        set_field_values(&tx, entity_id, fields, &definitions)?;
    }
    let relationships = list_relationships(&tx, Some(entity_id))?;
    rebuild_wiki_search(&tx, entity_id)?;
    for relationship in relationships {
        let other = if relationship.from_entity_id == entity_id {
            relationship.to_entity_id
        } else {
            relationship.from_entity_id
        };
        rebuild_wiki_search(&tx, &other)?;
    }
    tx.commit()?;
    crate::mentions::rebuild_all(db)?;
    get_entity(db, entity_id)
}

pub fn list_relationships(
    db: &Connection,
    entity_id: Option<&str>,
) -> Result<Vec<RelationshipView>> {
    let mut statement = db.prepare(
        "SELECT r.id, r.from_entity_id, f.name, r.to_entity_id, t.name,
                r.kind, r.label, r.direction, r.description, r.start_date, r.end_date,
                r.visibility, r.canon_branch_id, r.reveal_json
         FROM relationships r
         JOIN wiki_entities f ON f.id = r.from_entity_id
         JOIN wiki_entities t ON t.id = r.to_entity_id
         WHERE (?1 IS NULL OR r.from_entity_id = ?1 OR r.to_entity_id = ?1)
         ORDER BY r.created_at DESC",
    )?;
    let rows = statement.query_map(params![entity_id], |row| {
        Ok(RelationshipView {
            id: row.get(0)?,
            from_entity_id: row.get(1)?,
            from_name: row.get(2)?,
            to_entity_id: row.get(3)?,
            to_name: row.get(4)?,
            kind: row.get(5)?,
            label: row.get(6)?,
            direction: row.get(7)?,
            description: row.get(8)?,
            start_date: row.get(9)?,
            end_date: row.get(10)?,
            visibility: row.get(11)?,
            canon_branch_id: row.get(12)?,
            reveal: serde_json::from_str(&row.get::<_, String>(13)?)
                .unwrap_or_else(|_| serde_json::json!({})),
        })
    })?;
    let mut relationships = Vec::new();
    for row in rows {
        relationships.push(row?);
    }
    Ok(relationships)
}

pub fn create_relationship(
    db: &Connection,
    input: &NewRelationshipInput,
) -> Result<RelationshipView> {
    let kind = clean_name(&input.kind, "relationship kind")?;
    let label = clean_optional(input.label.clone(), "relationship label")?;
    let description = clean_optional(input.description.clone(), "description")?;
    let direction = input.direction.clone().unwrap_or_else(|| "directed".into());
    if direction != "directed" && direction != "bidirectional" {
        return Err(IstoryaError::invalid_input(
            "unknown relationship direction",
        ));
    }
    let visibility = input.visibility.clone().unwrap_or_else(|| "public".into());
    validate_visibility(&visibility)?;
    let reveal = input
        .reveal
        .clone()
        .unwrap_or_else(|| serde_json::json!({}));
    if !reveal.is_object() {
        return Err(IstoryaError::invalid_input(
            "reveal conditions must be a JSON object",
        ));
    }
    let reveal_json = serde_json::to_string(&reveal)
        .map_err(|_| IstoryaError::invalid_input("invalid reveal conditions"))?;
    if input.from_entity_id == input.to_entity_id {
        return Err(IstoryaError::invalid_input(
            "a relationship must connect two different entities",
        ));
    }
    for id in [&input.from_entity_id, &input.to_entity_id] {
        let exists: i64 = db.query_row(
            "SELECT count(*) FROM wiki_entities WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )?;
        if exists == 0 {
            return Err(IstoryaError::not_found("related entity not found"));
        }
    }
    let id = Uuid::new_v4().to_string();
    let now = now().to_rfc3339();
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO relationships(
           id, from_entity_id, to_entity_id, kind, description, visibility, created_at,
           label, direction, start_date, end_date, reveal_json, canon_branch_id, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?7)",
        params![
            id,
            input.from_entity_id,
            input.to_entity_id,
            kind,
            description,
            visibility,
            now,
            label,
            direction,
            input.start_date.clone(),
            input.end_date.clone(),
            reveal_json,
            input.canon_branch_id.clone(),
        ],
    )?;
    let relationships = list_relationships(&tx, Some(&input.from_entity_id))?;
    let relationship = relationships
        .into_iter()
        .find(|relationship| relationship.id == id)
        .ok_or_else(|| IstoryaError::not_found("relationship was not created"))?;
    rebuild_wiki_search(&tx, &input.from_entity_id)?;
    rebuild_wiki_search(&tx, &input.to_entity_id)?;
    tx.commit()?;
    Ok(relationship)
}

pub fn update_relationship(
    db: &Connection,
    relationship_id: &str,
    input: &UpdateRelationshipInput,
) -> Result<RelationshipView> {
    let current = list_relationships(db, None)?
        .into_iter()
        .find(|relationship| relationship.id == relationship_id)
        .ok_or_else(|| IstoryaError::not_found("relationship not found"))?;
    let kind = match input.kind.as_deref() {
        Some(value) => clean_name(value, "relationship kind")?,
        None => current.kind.clone(),
    };
    let label = match input.label.as_deref() {
        Some(value) => clean_optional(Some(value.to_string()), "relationship label")?,
        None => current.label.clone(),
    };
    let description = match input.description.as_deref() {
        Some(value) => clean_optional(Some(value.to_string()), "description")?,
        None => current.description.clone(),
    };
    let direction = input
        .direction
        .clone()
        .unwrap_or_else(|| current.direction.clone());
    if direction != "directed" && direction != "bidirectional" {
        return Err(IstoryaError::invalid_input(
            "unknown relationship direction",
        ));
    }
    let visibility = input
        .visibility
        .clone()
        .unwrap_or_else(|| current.visibility.clone());
    validate_visibility(&visibility)?;
    let start_date = match input.start_date.as_deref() {
        Some(value) => Some(value.trim().to_string()).filter(|value| !value.is_empty()),
        None => current.start_date.clone(),
    };
    let end_date = match input.end_date.as_deref() {
        Some(value) => Some(value.trim().to_string()).filter(|value| !value.is_empty()),
        None => current.end_date.clone(),
    };
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "UPDATE relationships
         SET kind = ?1, label = ?2, direction = ?3, description = ?4,
             visibility = ?5, start_date = ?6, end_date = ?7,
             canon_branch_id = ?8, updated_at = ?9
         WHERE id = ?10",
        params![
            kind,
            label,
            direction,
            description,
            visibility,
            start_date,
            end_date,
            input
                .canon_branch_id
                .clone()
                .or_else(|| current.canon_branch_id.clone()),
            now().to_rfc3339(),
            relationship_id,
        ],
    )?;
    rebuild_wiki_search(&tx, &current.from_entity_id)?;
    rebuild_wiki_search(&tx, &current.to_entity_id)?;
    let updated = list_relationships(&tx, Some(&current.from_entity_id))?
        .into_iter()
        .find(|relationship| relationship.id == relationship_id)
        .ok_or_else(|| IstoryaError::not_found("relationship was not updated"))?;
    tx.commit()?;
    Ok(updated)
}

fn rebuild_type_entities_search(db: &Connection, type_id: &str) -> Result<()> {
    let mut statement = db.prepare("SELECT id FROM wiki_entities WHERE type_id = ?1")?;
    let rows = statement.query_map(params![type_id], |row| row.get::<_, String>(0))?;
    let mut ids = Vec::new();
    for row in rows {
        ids.push(row?);
    }
    for entity_id in ids {
        rebuild_wiki_search(db, &entity_id)?;
    }
    Ok(())
}

fn rebuild_wiki_search(db: &Connection, entity_id: &str) -> Result<()> {
    let detail = get_entity(db, entity_id)?;
    let aliases = detail.aliases.join(" ");
    let fields = detail
        .fields
        .iter()
        .filter_map(|field| {
            let value = field.value.as_ref()?;
            let value = match value {
                Value::String(text) => text.clone(),
                Value::Null => return None,
                value => value.to_string(),
            };
            Some(format!(
                "{} {} {} {value}",
                field.label, field.section, field.field_key
            ))
        })
        .collect::<Vec<_>>()
        .join(" ");
    let relationships = detail
        .relationships
        .iter()
        .map(|relationship| {
            format!(
                "{} {} {} {} {}",
                relationship.kind,
                relationship.label,
                relationship.description,
                relationship.start_date.as_deref().unwrap_or(""),
                relationship.end_date.as_deref().unwrap_or(""),
            )
        })
        .collect::<Vec<_>>()
        .join(" ");
    db.execute(
        "DELETE FROM wiki_fts WHERE entity_id = ?1",
        params![entity_id],
    )?;
    db.execute(
        "INSERT INTO wiki_fts(
           entity_id, name, aliases, summary, fields, relationships, type_name
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            entity_id,
            detail.name,
            aliases,
            detail.summary,
            fields,
            relationships,
            detail.type_name,
        ],
    )?;
    Ok(())
}

pub fn delete_relationship(db: &Connection, relationship_id: &str) -> Result<()> {
    let entities: Option<(String, String)> = db
        .query_row(
            "SELECT from_entity_id, to_entity_id FROM relationships WHERE id = ?1",
            params![relationship_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let Some((from_entity_id, to_entity_id)) = entities else {
        return Err(IstoryaError::not_found("relationship not found"));
    };
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM relationships WHERE id = ?1",
        params![relationship_id],
    )?;
    rebuild_wiki_search(&tx, &from_entity_id)?;
    rebuild_wiki_search(&tx, &to_entity_id)?;
    tx.commit()?;
    crate::mentions::rebuild_all(db)?;
    Ok(())
}

pub fn search(db: &Connection, raw_query: &str, limit: usize) -> Result<WikiSearchResults> {
    let query = raw_query.trim().to_string();
    let Some(match_query) = crate::index::fts_query(&query) else {
        return Ok(WikiSearchResults {
            query,
            total: 0,
            hits: Vec::new(),
        });
    };
    let limit = limit.clamp(1, 100) as i64;
    let total: i64 = db.query_row(
        "SELECT count(*) FROM wiki_fts WHERE wiki_fts MATCH ?1",
        params![match_query],
        |row| row.get(0),
    )?;
    let mut statement = db.prepare(
        "SELECT wiki_fts.entity_id, e.type_id, t.name, e.name, e.summary,
                snippet(wiki_fts, -1, '', '', '…', 24)
         FROM wiki_fts
         JOIN wiki_entities e ON e.id = wiki_fts.entity_id
         JOIN wiki_entity_types t ON t.id = e.type_id
         WHERE wiki_fts MATCH ?1
         ORDER BY bm25(wiki_fts), e.name COLLATE NOCASE
         LIMIT ?2",
    )?;
    let rows = statement.query_map(params![match_query, limit], |row| {
        Ok(WikiSearchHit {
            entity_id: row.get(0)?,
            type_id: row.get(1)?,
            type_name: row.get(2)?,
            name: row.get(3)?,
            summary: row.get(4)?,
            snippet: row.get(5)?,
        })
    })?;
    let mut hits = Vec::new();
    for row in rows {
        hits.push(row?);
    }
    Ok(WikiSearchResults {
        query,
        total: total as usize,
        hits,
    })
}

pub fn create_reference(
    db: &Connection,
    input: &NewEntityReferenceInput,
) -> Result<EntityReferenceView> {
    let exists: i64 = db.query_row(
        "SELECT count(*) FROM wiki_entities WHERE id = ?1",
        params![input.entity_id],
        |row| row.get(0),
    )?;
    if exists == 0 {
        return Err(IstoryaError::not_found("entity not found"));
    }
    let reference_type = input.reference_type.trim();
    if !REFERENCE_TYPES.contains(&reference_type) {
        return Err(IstoryaError::invalid_input("unknown reference type"));
    }
    let target = clean_target(&input.target, "reference target")?;
    let label = clean_optional(input.label.clone(), "reference label")?;
    if reference_type == "document" {
        let exists: i64 = db.query_row(
            "SELECT count(*) FROM manuscript_docs WHERE doc_id = ?1",
            params![target],
            |row| row.get(0),
        )?;
        if exists == 0 {
            return Err(IstoryaError::not_found("referenced document not found"));
        }
    }
    let id = Uuid::new_v4().to_string();
    let created_at = now();
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO entity_references(id, entity_id, reference_type, target, label, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            id,
            input.entity_id,
            reference_type,
            target,
            label,
            created_at.to_rfc3339()
        ],
    )?;
    tx.execute(
        "UPDATE wiki_entities SET updated_at = ?1 WHERE id = ?2",
        params![created_at.to_rfc3339(), input.entity_id],
    )?;
    tx.commit()?;
    Ok(EntityReferenceView {
        id,
        reference_type: reference_type.to_string(),
        target,
        label,
        visibility: "public".into(),
        reveal: serde_json::json!({}),
        created_at,
    })
}

pub fn delete_reference(db: &Connection, reference_id: &str) -> Result<()> {
    let entity_id: Option<String> = db
        .query_row(
            "SELECT entity_id FROM entity_references WHERE id = ?1",
            params![reference_id],
            |row| row.get(0),
        )
        .optional()?;
    let Some(entity_id) = entity_id else {
        return Err(IstoryaError::not_found("reference not found"));
    };
    let now = now().to_rfc3339();
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM entity_references WHERE id = ?1",
        params![reference_id],
    )?;
    tx.execute(
        "UPDATE wiki_entities SET updated_at = ?1 WHERE id = ?2",
        params![now, entity_id],
    )?;
    tx.commit()?;
    Ok(())
}

fn list_references(db: &Connection, entity_id: &str) -> Result<Vec<EntityReferenceView>> {
    let mut statement = db.prepare(
        "SELECT id, reference_type, target, label, visibility, reveal_json, created_at
         FROM entity_references WHERE entity_id = ?1 ORDER BY created_at DESC",
    )?;
    let rows = statement.query_map(params![entity_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, String>(3)?,
            row.get::<_, String>(4)?,
            row.get::<_, String>(5)?,
            row.get::<_, String>(6)?,
        ))
    })?;
    let mut references = Vec::new();
    for row in rows {
        let (id, reference_type, target, label, visibility, reveal_json, created_at) = row?;
        let created_at = DateTime::parse_from_rfc3339(&created_at)
            .map_err(|error| IstoryaError::invalid_project(error.to_string()))?
            .with_timezone(&Utc);
        references.push(EntityReferenceView {
            id,
            reference_type,
            target,
            label,
            visibility,
            reveal: serde_json::from_str(&reveal_json).unwrap_or_else(|_| serde_json::json!({})),
            created_at,
        });
    }
    Ok(references)
}
