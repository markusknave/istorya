use std::path::Path;

use chrono::Utc;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{IstoryaError, Result};
use crate::project::Project;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetAttributionView {
    pub id: String,
    pub asset_path: String,
    pub title: String,
    pub author: String,
    pub source_url: String,
    pub license: String,
    pub notes: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AssetAttributionInput {
    pub asset_path: String,
    pub title: Option<String>,
    pub author: Option<String>,
    pub source_url: Option<String>,
    pub license: Option<String>,
    pub notes: Option<String>,
}

fn field(value: Option<String>, label: &str, limit: usize) -> Result<String> {
    let value = value.unwrap_or_default();
    let value = value.trim();
    if value.chars().count() > limit {
        return Err(IstoryaError::invalid_input(format!(
            "asset attribution {label} cannot exceed {limit} characters"
        )));
    }
    Ok(value.to_string())
}

fn normalize_path(path: &str) -> Result<String> {
    let normalized = path.trim().replace('\\', "/");
    if normalized.is_empty() {
        return Err(IstoryaError::invalid_input("asset path cannot be empty"));
    }
    if normalized.starts_with('/') || normalized.split('/').any(|part| part == "..") {
        return Err(IstoryaError::invalid_input(
            "asset path must be relative and stay inside the project",
        ));
    }
    if normalized.chars().count() > 500 {
        return Err(IstoryaError::invalid_input(
            "asset path cannot exceed 500 characters",
        ));
    }
    Ok(normalized)
}

fn attribution_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<AssetAttributionView> {
    Ok(AssetAttributionView {
        id: row.get(0)?,
        asset_path: row.get(1)?,
        title: row.get(2)?,
        author: row.get(3)?,
        source_url: row.get(4)?,
        license: row.get(5)?,
        notes: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

pub fn list(db: &Connection) -> Result<Vec<AssetAttributionView>> {
    let mut statement = db.prepare(
        "SELECT id, asset_path, title, author, source_url, license, notes, created_at, updated_at
         FROM asset_attributions ORDER BY asset_path, id",
    )?;
    let rows = statement.query_map([], attribution_from_row)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn upsert(db: &Connection, input: &AssetAttributionInput) -> Result<AssetAttributionView> {
    let asset_path = normalize_path(&input.asset_path)?;
    let title = field(input.title.clone(), "title", 300)?;
    let author = field(input.author.clone(), "author", 300)?;
    let source_url = field(input.source_url.clone(), "source URL", 1000)?;
    let license = field(input.license.clone(), "license", 300)?;
    let notes = field(input.notes.clone(), "notes", 4000)?;
    let existing: Option<(String, String)> = db
        .query_row(
            "SELECT id, created_at FROM asset_attributions WHERE asset_path = ?1",
            params![asset_path],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let stamp = Utc::now().to_rfc3339();
    let (id, created_at) = existing.unwrap_or_else(|| (Uuid::new_v4().to_string(), stamp.clone()));
    db.execute(
        "INSERT INTO asset_attributions(
           id, asset_path, title, author, source_url, license, notes, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(asset_path) DO UPDATE SET
           title = excluded.title,
           author = excluded.author,
           source_url = excluded.source_url,
           license = excluded.license,
           notes = excluded.notes,
           updated_at = excluded.updated_at",
        params![
            id, asset_path, title, author, source_url, license, notes, created_at, stamp
        ],
    )?;
    db.query_row(
        "SELECT id, asset_path, title, author, source_url, license, notes, created_at, updated_at
         FROM asset_attributions WHERE asset_path = ?1",
        params![asset_path],
        attribution_from_row,
    )
    .optional()?
    .ok_or_else(|| IstoryaError::not_found("asset attribution was not saved"))
}

pub fn delete(db: &Connection, attribution_id: &str) -> Result<()> {
    let changed = db.execute(
        "DELETE FROM asset_attributions WHERE id = ?1",
        params![attribution_id],
    )?;
    if changed == 0 {
        return Err(IstoryaError::not_found("asset attribution not found"));
    }
    Ok(())
}

impl Project {
    pub fn asset_attributions(&self) -> Result<Vec<AssetAttributionView>> {
        list(self.db().connection())
    }

    pub fn upsert_asset_attribution(
        &self,
        input: &AssetAttributionInput,
    ) -> Result<AssetAttributionView> {
        let _ = self.root();
        upsert(self.db().connection(), input)
    }

    pub fn delete_asset_attribution(&self, attribution_id: &str) -> Result<()> {
        delete(self.db().connection(), attribution_id)
    }

    pub fn asset_file_exists(&self, asset_path: &str) -> bool {
        let normalized = match normalize_path(asset_path) {
            Ok(value) => value,
            Err(_) => return false,
        };
        self.root().join(Path::new(&normalized)).is_file()
    }
}
