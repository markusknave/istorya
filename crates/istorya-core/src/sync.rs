use crate::error::{IstoryaError, Result};
use crate::paths::atomic_write;
use crate::project::Project;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const SYNC_STATE_FILE: &str = ".istorya/sync.json";
pub const CONFLICT_MARKER_FILE: &str = ".istorya/conflict.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictMarker {
    pub source_path: String,
    pub source_project_id: String,
    pub remote_project_id: String,
    pub remote_revision: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectManifest {
    pub project_id: String,
    pub title: String,
    pub revision: String,
    pub size: u64,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSyncState {
    pub server_url: String,
    pub remote_project_id: String,
    pub last_local_revision: String,
    pub last_remote_revision: String,
    pub last_synced_at: DateTime<Utc>,
    #[serde(default)]
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplacedProject {
    pub root: String,
    pub backup: String,
}

fn add_file_hash(hasher: &mut Sha256, relative: &Path, path: &Path, size: &mut u64) -> Result<()> {
    let mut file = File::open(path)?;
    let mut buffer = [0_u8; 64 * 1024];
    let name = relative.to_string_lossy().replace('\\', "/");
    hasher.update((name.len() as u64).to_le_bytes());
    hasher.update(name.as_bytes());
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        *size += read as u64;
        hasher.update(&buffer[..read]);
    }
    Ok(())
}

fn add_tree_hash(hasher: &mut Sha256, root: &Path, relative: &Path, size: &mut u64) -> Result<()> {
    let directory = root.join(relative);
    if !directory.is_dir() {
        return Ok(());
    }
    let mut entries = fs::read_dir(&directory)?.collect::<std::result::Result<Vec<_>, _>>()?;
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let file_type = entry.file_type()?;
        if file_type.is_symlink() {
            continue;
        }
        let path = entry.path();
        let name = relative.join(entry.file_name());
        if file_type.is_dir() {
            add_tree_hash(hasher, root, &name, size)?;
        } else if file_type.is_file()
            && path.file_name().and_then(|name| name.to_str()) != Some(".DS_Store")
        {
            add_file_hash(hasher, &name, &path, size)?;
        }
    }
    Ok(())
}

pub fn project_manifest(project: &Project) -> Result<ProjectManifest> {
    let temporary = tempfile::tempdir()?;
    let database = project.db().backup_to(temporary.path())?;
    let mut hasher = Sha256::new();
    let mut size = 0_u64;

    let manifest = project.root().join(crate::project::MANIFEST_FILE);
    if manifest.is_file() {
        add_file_hash(
            &mut hasher,
            Path::new(crate::project::MANIFEST_FILE),
            &manifest,
            &mut size,
        )?;
    }
    add_file_hash(
        &mut hasher,
        Path::new(&project.manifest().paths.database),
        &database,
        &mut size,
    )?;
    for directory in [
        &project.manifest().paths.manuscript,
        &project.manifest().paths.assets,
        "research",
        "notes",
    ] {
        add_tree_hash(&mut hasher, project.root(), Path::new(directory), &mut size)?;
    }

    Ok(ProjectManifest {
        project_id: project.manifest().project_id.to_string(),
        title: project.manifest().title.clone(),
        revision: hex::encode(hasher.finalize()),
        size,
        updated_at: project.manifest().updated_at,
    })
}

pub fn manifest_for_root(root: &Path) -> Result<ProjectManifest> {
    let project = Project::open(root)?;
    project_manifest(&project)
}

pub fn read_sync_state(root: &Path) -> Result<Option<ProjectSyncState>> {
    let path = root.join(SYNC_STATE_FILE);
    if !path.exists() {
        return Ok(None);
    }
    let text = fs::read_to_string(&path)?;
    let state: ProjectSyncState = serde_json::from_str(&text).map_err(|error| {
        IstoryaError::invalid_input(format!("project sync state is not valid JSON: {error}"))
    })?;
    Ok(Some(state))
}

pub fn write_sync_state(root: &Path, state: &ProjectSyncState) -> Result<()> {
    let path = root.join(SYNC_STATE_FILE);
    let text = serde_json::to_string_pretty(state)?;
    atomic_write(&path, format!("{text}\n").as_bytes())
}

pub fn read_conflict_marker(root: &Path) -> Result<Option<ConflictMarker>> {
    let path = root.join(CONFLICT_MARKER_FILE);
    if !path.exists() {
        return Ok(None);
    }
    let text = fs::read_to_string(&path)?;
    let marker: ConflictMarker = serde_json::from_str(&text).map_err(|error| {
        IstoryaError::invalid_input(format!("conflict marker is not valid JSON: {error}"))
    })?;
    Ok(Some(marker))
}

pub fn write_conflict_marker(root: &Path, marker: &ConflictMarker) -> Result<()> {
    let path = root.join(CONFLICT_MARKER_FILE);
    let text = serde_json::to_string_pretty(marker)?;
    atomic_write(&path, format!("{text}\n").as_bytes())
}

pub fn clear_sync_state(root: &Path) -> Result<()> {
    let path = root.join(SYNC_STATE_FILE);
    if path.exists() {
        fs::remove_file(path)?;
    }
    Ok(())
}

pub fn export_bundle(project: &Project, destination: &Path) -> Result<PathBuf> {
    project.export_portable_package(Some(destination))
}

pub fn import_bundle(archive: &Path, destination: &Path) -> Result<PathBuf> {
    Project::import_portable_package(archive, destination)
}

pub fn replace_with_bundle(root: &Path, archive: &Path) -> Result<ReplacedProject> {
    let title = {
        let project = Project::open(root)?;
        project.manifest().title.clone()
    };
    let parent = root
        .parent()
        .ok_or_else(|| IstoryaError::invalid_input("project has no parent folder"))?;
    let staging = parent.join(format!(".istorya-sync-{}", Uuid::new_v4()));
    if let Err(error) = import_bundle(archive, &staging) {
        let _ = fs::remove_dir_all(&staging);
        return Err(error);
    }

    let state = root.join(SYNC_STATE_FILE);
    if state.is_file() {
        let target = staging.join(SYNC_STATE_FILE);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(&state, &target)?;
    }

    let stamp = Utc::now().format("%Y%m%dT%H%M%S");
    let backup = parent.join(format!(".{title}-pre-sync-{stamp}"));
    if let Err(error) = fs::rename(root, &backup) {
        let _ = fs::remove_dir_all(&staging);
        return Err(IstoryaError::io(format!(
            "cannot move the current project aside: {error}"
        )));
    }
    if let Err(error) = fs::rename(&staging, root) {
        let _ = fs::rename(&backup, root);
        let _ = fs::remove_dir_all(&staging);
        return Err(IstoryaError::io(format!(
            "cannot install synchronized project: {error}"
        )));
    }
    Ok(ReplacedProject {
        root: root.to_string_lossy().into_owned(),
        backup: backup.to_string_lossy().into_owned(),
    })
}

pub fn conflict_destination(root: &Path, stamp: &str) -> PathBuf {
    let parent = root.parent().unwrap_or(Path::new("."));
    let name = root
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("project");
    parent.join(format!("{name} (conflict {stamp})"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn manifest_tracks_manuscript_changes_and_state_round_trips() {
        let dir = tempdir().unwrap();
        let project = Project::create(&dir.path().join("Road"), "Road", "Tester").unwrap();
        let first = project_manifest(&project).unwrap();
        let document = project
            .snapshot()
            .books
            .first()
            .unwrap()
            .chapters
            .first()
            .unwrap()
            .id
            .clone();
        let chapter = project.read_document(&document).unwrap();
        project
            .save_document(&document, &format!("{}\nnew words", chapter.content), false)
            .unwrap();
        let second = project_manifest(&project).unwrap();
        assert_ne!(first.revision, second.revision);

        let state = ProjectSyncState {
            server_url: "https://127.0.0.1:43117".into(),
            remote_project_id: first.project_id.clone(),
            last_local_revision: second.revision.clone(),
            last_remote_revision: second.revision.clone(),
            last_synced_at: Utc::now(),
            last_error: None,
        };
        write_sync_state(project.root(), &state).unwrap();
        assert_eq!(
            read_sync_state(project.root()).unwrap().unwrap().server_url,
            state.server_url
        );
    }
}
