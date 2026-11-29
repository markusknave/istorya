use crate::error::{IstoryaError, Result};
use crate::manuscript::Document;
use crate::paths::{atomic_write, resolve};
use chrono::{DateTime, Duration, Utc};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const VERSIONS_DIR: &str = ".istorya/versions";
pub const SNAPSHOT_INTERVAL_SECONDS: i64 = 60;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionInfo {
    pub id: String,
    pub document_id: String,
    pub created_at: DateTime<Utc>,
    pub word_count: u32,
}

pub struct VersionStore {
    root: PathBuf,
}

impl VersionStore {
    pub fn new(project_root: impl Into<PathBuf>) -> Self {
        Self {
            root: project_root.into(),
        }
    }

    /// Snapshot a saved document. Automatic snapshots are throttled to one per
    /// document per minute; manual snapshots always run.
    pub fn snapshot(
        &self,
        db: &Connection,
        document: &Document,
        manual: bool,
    ) -> Result<Option<VersionInfo>> {
        if !manual {
            if let Some(last) = self.last_created_at(db, &document.id)? {
                if Utc::now() - last < Duration::seconds(SNAPSHOT_INTERVAL_SECONDS) {
                    return Ok(None);
                }
            }
        }

        let id = Uuid::new_v4().to_string();
        let created_at = Utc::now();
        let stamp = created_at.format("%Y%m%dT%H%M%S%.3fZ").to_string();
        let short = &id[..8];
        let rel = format!("{VERSIONS_DIR}/{}/{stamp}_{short}.md", document.id);
        let path = resolve(&self.root, Path::new(&rel))?;
        atomic_write(&path, document.content.as_bytes())?;

        let info = VersionInfo {
            id: id.clone(),
            document_id: document.id.clone(),
            created_at,
            word_count: document.word_count,
        };
        db.execute(
            "INSERT INTO version_snapshots(id, document_id, created_at, word_count, file)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                info.id,
                info.document_id,
                info.created_at.to_rfc3339(),
                info.word_count,
                rel
            ],
        )?;
        Ok(Some(info))
    }

    fn last_created_at(&self, db: &Connection, document_id: &str) -> Result<Option<DateTime<Utc>>> {
        let value: Option<String> = db
            .query_row(
                "SELECT created_at FROM version_snapshots
                 WHERE document_id = ?1 ORDER BY created_at DESC LIMIT 1",
                params![document_id],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value
            .and_then(|text| DateTime::parse_from_rfc3339(&text).ok())
            .map(|value| value.with_timezone(&Utc)))
    }

    pub fn list(&self, db: &Connection, document_id: &str) -> Result<Vec<VersionInfo>> {
        let mut statement = db.prepare(
            "SELECT id, document_id, created_at, word_count
             FROM version_snapshots WHERE document_id = ?1
             ORDER BY created_at DESC",
        )?;
        let rows = statement.query_map(params![document_id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, u32>(3)?,
            ))
        })?;
        let mut versions = Vec::new();
        for row in rows {
            let (id, document_id, created_at, word_count) = row?;
            if let Ok(created_at) = DateTime::parse_from_rfc3339(&created_at) {
                versions.push(VersionInfo {
                    id,
                    document_id,
                    created_at: created_at.with_timezone(&Utc),
                    word_count,
                });
            }
        }
        Ok(versions)
    }

    pub fn read(&self, db: &Connection, document_id: &str, version_id: &str) -> Result<String> {
        let file: Option<String> = db
            .query_row(
                "SELECT file FROM version_snapshots WHERE id = ?1 AND document_id = ?2",
                params![version_id, document_id],
                |row| row.get(0),
            )
            .optional()?;
        let file = file.ok_or_else(|| {
            IstoryaError::not_found(format!("version {version_id} is not in this document"))
        })?;
        let path = resolve(&self.root, Path::new(&file))?;
        Ok(std::fs::read_to_string(&path)?)
    }
}
