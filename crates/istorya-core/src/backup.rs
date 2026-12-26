use std::io::Write;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Duration, Utc};
use rand_core::{OsRng, RngCore};
use rusqlite::{OptionalExtension, params};
use serde::Serialize;

use crate::error::{IstoryaError, Result};
use crate::project::Project;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPolicy {
    pub interval_minutes: i64,
    pub retention_days: i64,
    pub archive_retention_days: i64,
    pub last_backup_at: Option<String>,
    pub encrypt_scheduled: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupEntry {
    pub path: String,
    pub size: u64,
    pub modified_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPreview {
    pub archive: String,
    pub backup_title: String,
    pub current_title: String,
    pub backup_chapters: usize,
    pub current_chapters: usize,
    pub backup_scenes: usize,
    pub current_scenes: usize,
    pub backup_words: u32,
    pub current_words: u32,
    pub backup_entities: usize,
    pub current_entities: usize,
    pub backup_maps: usize,
    pub current_maps: usize,
}

struct ProjectCounts {
    title: String,
    chapters: usize,
    scenes: usize,
    words: u32,
    entities: usize,
    maps: usize,
}

fn counts(project: &Project) -> Result<ProjectCounts> {
    let snapshot = project.snapshot();
    let chapters = snapshot.books.iter().map(|book| book.chapters.len()).sum();
    let scenes = snapshot
        .books
        .iter()
        .flat_map(|book| book.chapters.iter())
        .map(|chapter| chapter.scenes.len())
        .sum();
    let entities = project.entities(None)?.len();
    let maps = project.maps()?.len();
    Ok(ProjectCounts {
        title: snapshot.manifest.title,
        chapters,
        scenes,
        words: snapshot.total_words,
        entities,
        maps,
    })
}

pub fn preview_full_backup(project: &Project, archive: &Path) -> Result<BackupPreview> {
    preview_full_backup_with_password(project, archive, None)
}

pub fn preview_full_backup_with_password(
    project: &Project,
    archive: &Path,
    password: Option<&str>,
) -> Result<BackupPreview> {
    if !archive.is_file() {
        return Err(IstoryaError::not_found("backup archive not found"));
    }
    let current = counts(project)?;
    let staging = tempfile::tempdir()?;
    let restored = staging.path().join("backup");
    Project::import_portable_package_with_password(archive, &restored, password)?;
    let backup_project = Project::open(&restored)?;
    let backup = counts(&backup_project)?;
    Ok(BackupPreview {
        archive: archive.to_string_lossy().into_owned(),
        backup_title: backup.title,
        current_title: current.title,
        backup_chapters: backup.chapters,
        current_chapters: current.chapters,
        backup_scenes: backup.scenes,
        current_scenes: current.scenes,
        backup_words: backup.words,
        current_words: current.words,
        backup_entities: backup.entities,
        current_entities: current.entities,
        backup_maps: backup.maps,
        current_maps: current.maps,
    })
}

pub fn restore_full_backup(
    project: &Project,
    archive: &Path,
    destination: &Path,
) -> Result<String> {
    restore_full_backup_with_password(project, archive, destination, None)
}

fn normalized_path(path: &Path) -> PathBuf {
    if let Ok(canonical) = path.canonicalize() {
        return canonical;
    }
    if let Some(parent) = path.parent() {
        if let Ok(canonical) = parent.canonicalize() {
            if let Some(name) = path.file_name() {
                return canonical.join(name);
            }
        }
    }
    path.to_path_buf()
}

pub fn restore_full_backup_with_password(
    project: &Project,
    archive: &Path,
    destination: &Path,
    password: Option<&str>,
) -> Result<String> {
    if !archive.is_file() {
        return Err(IstoryaError::not_found("backup archive not found"));
    }
    if normalized_path(destination).starts_with(normalized_path(project.root())) {
        return Err(IstoryaError::invalid_input(
            "restore destination must be outside the open project",
        ));
    }
    Project::import_portable_package_with_password(archive, destination, password)?;
    Ok(destination.to_string_lossy().into_owned())
}

fn backup_directory(root: &Path) -> PathBuf {
    root.join(".istorya").join("backups")
}

pub fn policy(project: &Project) -> Result<BackupPolicy> {
    let mut row = project
        .db()
        .connection()
        .query_row(
            "SELECT interval_minutes, retention_days, archive_retention_days, last_backup_at,
                    encrypt_scheduled
             FROM backup_policy WHERE id = 1",
            [],
            |row| {
                Ok(BackupPolicy {
                    interval_minutes: row.get(0)?,
                    retention_days: row.get(1)?,
                    archive_retention_days: row.get(2)?,
                    last_backup_at: row.get(3)?,
                    encrypt_scheduled: row.get(4)?,
                })
            },
        )
        .optional()?;
    Ok(row.take().unwrap_or(BackupPolicy {
        interval_minutes: 0,
        retention_days: 30,
        archive_retention_days: 60,
        last_backup_at: None,
        encrypt_scheduled: false,
    }))
}

pub fn set_policy(
    project: &Project,
    interval_minutes: i64,
    retention_days: i64,
) -> Result<BackupPolicy> {
    if !(0..=10_080).contains(&interval_minutes) {
        return Err(IstoryaError::invalid_input(
            "backup interval must be between 0 and 10080 minutes",
        ));
    }
    if !(0..=3650).contains(&retention_days) {
        return Err(IstoryaError::invalid_input(
            "backup retention must be between 0 and 3650 days",
        ));
    }
    project.db().connection().execute(
        "UPDATE backup_policy SET interval_minutes = ?1, retention_days = ?2,
           updated_at = ?3 WHERE id = 1",
        params![interval_minutes, retention_days, Utc::now().to_rfc3339()],
    )?;
    purge(project)?;
    policy(project)
}

pub fn set_scheduled_encryption(project: &Project, enabled: bool) -> Result<BackupPolicy> {
    project.db().connection().execute(
        "UPDATE backup_policy SET encrypt_scheduled = ?1, updated_at = ?2 WHERE id = 1",
        params![enabled, Utc::now().to_rfc3339()],
    )?;
    policy(project)
}

pub fn set_archive_retention(project: &Project, days: i64) -> Result<BackupPolicy> {
    if !(0..=3650).contains(&days) {
        return Err(IstoryaError::invalid_input(
            "archive retention must be between 0 and 3650 days",
        ));
    }
    project.db().connection().execute(
        "UPDATE backup_policy SET archive_retention_days = ?1, updated_at = ?2 WHERE id = 1",
        params![days, Utc::now().to_rfc3339()],
    )?;
    crate::archive::purge(project)?;
    policy(project)
}

pub fn full_backup(project: &Project) -> Result<String> {
    full_backup_with_password(project, None)
}

pub fn full_backup_with_password(project: &Project, password: Option<&str>) -> Result<String> {
    let directory = backup_directory(project.root());
    std::fs::create_dir_all(&directory)?;
    let target = directory.join(format!(
        "full-{}.istorya.zip",
        Utc::now().format("%Y%m%dT%H%M%S%.3fZ")
    ));
    let path = project.export_portable_package_with_password(Some(&target), password)?;
    project.db().connection().execute(
        "UPDATE backup_policy SET last_backup_at = ?1, updated_at = ?1 WHERE id = 1",
        params![Utc::now().to_rfc3339()],
    )?;
    purge(project)?;
    Ok(path.to_string_lossy().to_string())
}

pub fn maybe_full_backup(project: &Project) -> Result<Option<String>> {
    maybe_full_backup_with_password(project, None)
}

pub fn maybe_full_backup_with_password(
    project: &Project,
    password: Option<&str>,
) -> Result<Option<String>> {
    let policy = policy(project)?;
    if policy.interval_minutes <= 0 {
        return Ok(None);
    }
    let due = match &policy.last_backup_at {
        Some(value) => match DateTime::parse_from_rfc3339(value) {
            Ok(last) => {
                Utc::now() - last.with_timezone(&Utc) >= Duration::minutes(policy.interval_minutes)
            }
            Err(_) => true,
        },
        None => true,
    };
    if !due {
        return Ok(None);
    }
    if !policy.encrypt_scheduled {
        return Ok(Some(full_backup(project)?));
    }
    let key = password
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| {
            IstoryaError::invalid_input("encrypted scheduled backups require the backup key")
        })?;
    Ok(Some(full_backup_with_password(project, Some(key))?))
}

/// Load or create a per-installation random key for automatic backup encryption.
/// The key lives beside the settings file with owner-only permissions.
pub fn local_backup_key(path: &Path) -> Result<String> {
    if path.is_file() {
        let key = std::fs::read_to_string(path)?.trim().to_owned();
        if key.len() >= 32 {
            return Ok(key);
        }
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let mut bytes = [0_u8; 32];
    OsRng.fill_bytes(&mut bytes);
    let key = hex::encode(bytes);
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    match options.open(path) {
        Ok(mut file) => {
            file.write_all(key.as_bytes())?;
            file.write_all(b"\n")?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
            }
            Ok(key)
        }
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
            let key = std::fs::read_to_string(path)?.trim().to_owned();
            if key.len() < 32 {
                return Err(IstoryaError::invalid_input(
                    "local backup key file is invalid",
                ));
            }
            Ok(key)
        }
        Err(error) => Err(error.into()),
    }
}

pub fn purge(project: &Project) -> Result<usize> {
    let policy = policy(project)?;
    if policy.retention_days <= 0 {
        return Ok(0);
    }
    let directory = backup_directory(project.root());
    if !directory.is_dir() {
        return Ok(0);
    }
    let cutoff = Utc::now() - Duration::days(policy.retention_days);
    let mut removed = 0;
    for entry in std::fs::read_dir(directory)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("");
        if !name.starts_with("full-") || !name.ends_with(".istorya.zip") {
            continue;
        }
        let modified = entry
            .metadata()
            .and_then(|metadata| metadata.modified())
            .ok()
            .map(DateTime::<Utc>::from);
        if let Some(modified) = modified
            && modified < cutoff
        {
            std::fs::remove_file(path)?;
            removed += 1;
        }
    }
    Ok(removed)
}

pub fn entries(project: &Project) -> Result<Vec<BackupEntry>> {
    let directory = backup_directory(project.root());
    if !directory.is_dir() {
        return Ok(Vec::new());
    }
    let mut backups = Vec::new();
    for entry in std::fs::read_dir(directory)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("");
        if !name.starts_with("full-") || !name.ends_with(".istorya.zip") {
            continue;
        }
        let metadata = entry.metadata()?;
        let modified = metadata
            .modified()
            .map(DateTime::<Utc>::from)
            .unwrap_or_else(|_| Utc::now());
        backups.push(BackupEntry {
            path: path.to_string_lossy().to_string(),
            size: metadata.len(),
            modified_at: modified.to_rfc3339(),
        });
    }
    backups.sort_by(|left, right| right.modified_at.cmp(&left.modified_at));
    Ok(backups)
}

impl Project {
    pub fn run_full_backup_with_password(&self, password: Option<&str>) -> Result<String> {
        full_backup_with_password(self, password)
    }

    pub fn preview_full_backup_with_password(
        &self,
        archive: &Path,
        password: Option<&str>,
    ) -> Result<BackupPreview> {
        preview_full_backup_with_password(self, archive, password)
    }

    pub fn restore_full_backup_with_password(
        &self,
        archive: &Path,
        destination: &Path,
        password: Option<&str>,
    ) -> Result<String> {
        restore_full_backup_with_password(self, archive, destination, password)
    }

    pub fn backup_policy(&self) -> Result<BackupPolicy> {
        policy(self)
    }

    pub fn set_backup_policy(
        &self,
        interval_minutes: i64,
        retention_days: i64,
    ) -> Result<BackupPolicy> {
        set_policy(self, interval_minutes, retention_days)
    }

    pub fn set_archive_retention(&self, days: i64) -> Result<BackupPolicy> {
        set_archive_retention(self, days)
    }

    pub fn run_full_backup(&self) -> Result<String> {
        full_backup(self)
    }

    pub fn maybe_run_full_backup(&self) -> Result<Option<String>> {
        maybe_full_backup(self)
    }

    pub fn maybe_run_full_backup_with_password(
        &self,
        password: Option<&str>,
    ) -> Result<Option<String>> {
        maybe_full_backup_with_password(self, password)
    }

    pub fn set_scheduled_backup_encryption(&self, enabled: bool) -> Result<BackupPolicy> {
        set_scheduled_encryption(self, enabled)
    }

    pub fn backup_entries(&self) -> Result<Vec<BackupEntry>> {
        entries(self)
    }

    pub fn preview_full_backup(&self, archive: &Path) -> Result<BackupPreview> {
        preview_full_backup(self, archive)
    }

    pub fn restore_full_backup(&self, archive: &Path, destination: &Path) -> Result<String> {
        restore_full_backup(self, archive, destination)
    }
}
