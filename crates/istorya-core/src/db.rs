use crate::error::{IstoryaError, Result, codes};
use chrono::Utc;
use rusqlite::{Connection, params};
use serde::Serialize;
use std::path::{Path, PathBuf};

pub const SCHEMA_VERSION: i64 = 22;
const SCHEMA_V1: &str = include_str!("schema_v1.sql");
const SCHEMA_V2: &str = include_str!("schema_v2.sql");
const SCHEMA_V3: &str = include_str!("schema_v3.sql");
const SCHEMA_V4: &str = include_str!("schema_v4.sql");
const SCHEMA_V5: &str = include_str!("schema_v5.sql");
const SCHEMA_V6: &str = include_str!("schema_v6.sql");
const SCHEMA_V7: &str = include_str!("schema_v7.sql");
const SCHEMA_V8: &str = include_str!("schema_v8.sql");
const SCHEMA_V9: &str = include_str!("schema_v9.sql");
const SCHEMA_V10: &str = include_str!("schema_v10.sql");
const SCHEMA_V11: &str = include_str!("schema_v11.sql");
const SCHEMA_V12: &str = include_str!("schema_v12.sql");
const SCHEMA_V13: &str = include_str!("schema_v13.sql");
const SCHEMA_V14: &str = include_str!("schema_v14.sql");
const SCHEMA_V15: &str = include_str!("schema_v15.sql");
const SCHEMA_V16: &str = include_str!("schema_v16.sql");
const SCHEMA_V17: &str = include_str!("schema_v17.sql");
const SCHEMA_V18: &str = include_str!("schema_v18.sql");
const SCHEMA_V19: &str = include_str!("schema_v19.sql");
const SCHEMA_V20: &str = include_str!("schema_v20.sql");
const SCHEMA_V21: &str = include_str!("schema_v21.sql");
const SCHEMA_V22: &str = include_str!("schema_v22.sql");
pub const DEFAULT_BRANCH_ID: &str = "00000000-0000-4000-8000-000000000001";
pub const DEFAULT_PROFILE_ID: &str = "00000000-0000-4000-8000-000000000002";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbIntegrity {
    pub ok: bool,
    pub messages: Vec<String>,
}

/// Owns the single SQLite connection for an open project.
pub struct ProjectDb {
    conn: Connection,
}

impl ProjectDb {
    pub fn open(db_path: &Path, backup_dir: &Path) -> Result<Self> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut conn = Connection::open(db_path)
            .map_err(|e| IstoryaError::new(codes::DB, format!("cannot open {:?}: {e}", db_path)))?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             PRAGMA synchronous=NORMAL;
             PRAGMA foreign_keys=ON;
             PRAGMA busy_timeout=5000;",
        )?;

        let existing_tables: i64 = conn.query_row(
            "SELECT count(*) FROM sqlite_master WHERE type = 'table'",
            [],
            |row| row.get(0),
        )?;
        let current: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;

        if current > SCHEMA_VERSION {
            return Err(IstoryaError::new(
                codes::UNSUPPORTED_FORMAT,
                format!(
                    "project database uses schema {current}; this build supports {SCHEMA_VERSION}"
                ),
            ));
        }

        if current < SCHEMA_VERSION {
            if existing_tables > 0 {
                backup_database(&conn, backup_dir)?;
            }
            migrate(&mut conn, current)?;
        }

        Ok(Self { conn })
    }

    pub fn connection(&self) -> &Connection {
        &self.conn
    }

    pub fn schema_version(&self) -> Result<i64> {
        Ok(self
            .conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))?)
    }

    pub fn integrity(&self) -> Result<DbIntegrity> {
        let mut messages = Vec::new();
        let mut statement = self.conn.prepare("PRAGMA integrity_check")?;
        let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
        for row in rows {
            let message = row?;
            if message != "ok" {
                messages.push(message);
            }
        }
        let fk_violations: i64 = self
            .conn
            .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |row| {
                row.get(0)
            })
            .unwrap_or_else(|_| {
                // pragma_foreign_key_check is a table-valued function in modern
                // SQLite; count rows from the pragma directly when unavailable.
                let mut count = 0;
                if let Ok(mut stmt) = self.conn.prepare("PRAGMA foreign_key_check") {
                    if let Ok(mut rows) = stmt.query([]) {
                        while let Ok(Some(_)) = rows.next() {
                            count += 1;
                        }
                    }
                }
                count
            });
        if fk_violations > 0 {
            messages.push(format!("{fk_violations} foreign key violation(s)"));
        }
        Ok(DbIntegrity {
            ok: messages.is_empty(),
            messages,
        })
    }

    /// `VACUUM INTO` a consistent copy. Used before migrations and by manual
    /// project backups.
    pub fn backup_to(&self, target: &Path) -> Result<PathBuf> {
        backup_database(&self.conn, target)
    }

    pub fn set_meta(&self, key: &str, value: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO meta(key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn get_meta(&self, key: &str) -> Result<Option<String>> {
        let mut statement = self.conn.prepare("SELECT value FROM meta WHERE key = ?1")?;
        let mut rows = statement.query(params![key])?;
        Ok(rows
            .next()?
            .map(|row| row.get::<_, String>(0))
            .transpose()?)
    }
}

fn migrate(conn: &mut Connection, from: i64) -> Result<()> {
    if from > SCHEMA_VERSION {
        return Err(IstoryaError::new(
            codes::UNSUPPORTED_FORMAT,
            "database schema is newer than this build",
        ));
    }
    let now = Utc::now().to_rfc3339();
    let tx = conn.transaction()?;
    if from < 1 {
        tx.execute_batch(SCHEMA_V1)?;
        tx.execute(
            "INSERT OR IGNORE INTO canon_branches(id, name, parent_id, is_default, created_at)
             VALUES (?1, 'Main', NULL, 1, ?2)",
            params![DEFAULT_BRANCH_ID, now],
        )?;
        tx.execute(
            "INSERT OR IGNORE INTO reader_profiles(id, name, canon_branch_id, created_at)
             VALUES (?1, 'Default reader', ?2, ?3)",
            params![DEFAULT_PROFILE_ID, DEFAULT_BRANCH_ID, now],
        )?;
        tx.execute(
            "INSERT OR IGNORE INTO meta(key, value) VALUES ('created_at', ?1)",
            params![now],
        )?;
        tx.execute(
            "INSERT OR IGNORE INTO meta(key, value) VALUES ('app_version', ?1)",
            params![env!("CARGO_PKG_VERSION")],
        )?;
    }
    if from < 2 {
        tx.execute_batch(SCHEMA_V2)?;
    }
    if from < 3 {
        tx.execute_batch(SCHEMA_V3)?;
    }
    if from < 4 {
        tx.execute_batch(SCHEMA_V4)?;
    }
    if from < 5 {
        tx.execute_batch(SCHEMA_V5)?;
    }
    if from < 6 {
        tx.execute_batch(SCHEMA_V6)?;
    }
    if from < 7 {
        tx.execute_batch(SCHEMA_V7)?;
    }
    if from < 8 {
        tx.execute_batch(SCHEMA_V8)?;
    }
    if from < 9 {
        tx.execute_batch(SCHEMA_V9)?;
    }
    if from < 10 {
        tx.execute_batch(SCHEMA_V10)?;
    }
    if from < 11 {
        tx.execute_batch(SCHEMA_V11)?;
    }
    if from < 12 {
        tx.execute_batch(SCHEMA_V12)?;
    }
    if from < 13 {
        tx.execute_batch(SCHEMA_V13)?;
    }
    if from < 14 {
        tx.execute_batch(SCHEMA_V14)?;
    }
    if from < 15 {
        tx.execute_batch(SCHEMA_V15)?;
    }
    if from < 16 {
        tx.execute_batch(SCHEMA_V16)?;
    }
    if from < 17 {
        tx.execute_batch(SCHEMA_V17)?;
    }
    if from < 18 {
        tx.execute_batch(SCHEMA_V18)?;
    }
    if from < 19 {
        tx.execute_batch(SCHEMA_V19)?;
    }
    if from < 20 {
        tx.execute_batch(SCHEMA_V20)?;
    }
    if from < 21 {
        tx.execute_batch(SCHEMA_V21)?;
    }
    if from < 22 {
        tx.execute_batch(SCHEMA_V22)?;
    }
    tx.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    tx.commit()?;
    Ok(())
}

fn backup_database(conn: &Connection, dir: &Path) -> Result<PathBuf> {
    std::fs::create_dir_all(dir)?;
    let stamp = Utc::now().format("%Y%m%dT%H%M%S%.3fZ");
    let target = dir.join(format!("{stamp}.db"));
    single_backup(conn, &target)?;
    Ok(target)
}

fn single_backup(conn: &Connection, target: &Path) -> Result<()> {
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)?;
    }
    if target.exists() {
        return Err(IstoryaError::io(format!(
            "backup target {:?} already exists",
            target
        )));
    }
    let escaped = target.to_string_lossy().replace('\'', "''");
    conn.execute_batch(&format!("VACUUM INTO '{escaped}'"))?;
    Ok(())
}
