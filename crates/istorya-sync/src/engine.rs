use crate::client::SyncClient;
use crate::error::{Result, SyncError};
use crate::protocol::{SyncOutcome, SyncStatus};
use chrono::Utc;
use istorya_core::project::{Project, list_projects};
use istorya_core::sync::{
    ConflictMarker, ProjectManifest, ProjectSyncState, clear_sync_state, conflict_destination,
    export_bundle, import_bundle, manifest_for_root, read_conflict_marker, read_sync_state,
    replace_with_bundle, write_conflict_marker, write_sync_state,
};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use tempfile::{Builder, TempDir};

#[derive(Debug)]
pub struct SyncAllOutcome {
    pub path: PathBuf,
    pub title: String,
    pub result: Result<SyncOutcome>,
}

fn same_path(left: &Path, right: &Path) -> bool {
    let left = std::fs::canonicalize(left).unwrap_or_else(|_| left.to_path_buf());
    let right = std::fs::canonicalize(right).unwrap_or_else(|_| right.to_path_buf());
    left == right
}

fn state_for(
    server_url: &str,
    remote: &ProjectManifest,
    local: &ProjectManifest,
) -> ProjectSyncState {
    ProjectSyncState {
        server_url: server_url.to_string(),
        remote_project_id: remote.project_id.clone(),
        last_local_revision: local.revision.clone(),
        last_remote_revision: remote.revision.clone(),
        last_synced_at: Utc::now(),
        last_error: None,
    }
}

fn push_conflict(error: &SyncError) -> Option<ProjectManifest> {
    match error {
        SyncError::Api(error) => error.manifest.as_deref().cloned(),
        _ => None,
    }
}

fn tempdir_near(path: &Path) -> Result<TempDir> {
    let parent = path.parent().unwrap_or(path);
    std::fs::create_dir_all(parent)?;
    Ok(Builder::new().prefix(".istorya-sync-").tempdir_in(parent)?)
}

async fn download_to_file(
    client: &SyncClient,
    remote_id: &str,
    near: &Path,
) -> Result<(TempDir, PathBuf)> {
    let bytes = client.bundle(remote_id).await?;
    let directory = tempdir_near(near)?;
    let path = directory.path().join("project.istorya.zip");
    tokio::fs::write(&path, bytes).await?;
    Ok((directory, path))
}

fn existing_conflict(root: &Path, remote: &ProjectManifest) -> Option<String> {
    let parent = root.parent()?;
    for entry in std::fs::read_dir(parent).ok()?.flatten() {
        let path = entry.path();
        if !path.is_dir() || same_path(&path, root) {
            continue;
        }
        let Ok(Some(marker)) = read_conflict_marker(&path) else {
            continue;
        };
        if marker.remote_revision == remote.revision
            && same_path(Path::new(&marker.source_path), root)
        {
            return Some(path.to_string_lossy().into_owned());
        }
    }
    None
}

fn conflict_copy(client_archive: &Path, root: &Path, remote: &ProjectManifest) -> Result<String> {
    if let Some(existing) = existing_conflict(root, remote) {
        return Ok(existing);
    }
    let stamp = Utc::now().format("%Y%m%dT%H%M%S");
    let mut destination = conflict_destination(root, &stamp.to_string());
    let mut suffix = 1;
    while destination.exists() {
        destination = root.parent().unwrap_or(Path::new(".")).join(format!(
            "{} (conflict {stamp}-{suffix})",
            root.file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("project")
        ));
        suffix += 1;
    }
    import_bundle(client_archive, &destination)?;
    clear_sync_state(&destination)?;
    let local = manifest_for_root(root)?;
    write_conflict_marker(
        &destination,
        &ConflictMarker {
            source_path: root.to_string_lossy().into_owned(),
            source_project_id: local.project_id,
            remote_project_id: remote.project_id.clone(),
            remote_revision: remote.revision.clone(),
            created_at: Utc::now(),
        },
    )?;
    Ok(destination.to_string_lossy().into_owned())
}

async fn pull(
    client: &SyncClient,
    server_url: &str,
    root: &Path,
    remote: &ProjectManifest,
) -> Result<SyncOutcome> {
    let (_directory, archive) = download_to_file(client, &remote.project_id, root).await?;
    let replaced = replace_with_bundle(root, &archive)?;
    let applied = manifest_for_root(root)?;
    let state = state_for(server_url, remote, &applied);
    write_sync_state(root, &state)?;
    Ok(SyncOutcome {
        status: SyncStatus::Pulled,
        message: format!(
            "Pulled {} from the desktop. Previous copy: {}",
            remote.title, replaced.backup
        ),
        local_revision: remote.revision.clone(),
        remote_revision: remote.revision.clone(),
        conflict_path: None,
    })
}

async fn push(
    client: &SyncClient,
    server_url: &str,
    root: &Path,
    local: &ProjectManifest,
    remote: &ProjectManifest,
) -> Result<SyncOutcome> {
    let directory = tempdir_near(root)?;
    let archive = directory.path().join("project.istorya.zip");
    let project = Project::open(root)?;
    export_bundle(&project, &archive)?;
    let response = match client
        .push(
            &remote.project_id,
            &remote.revision,
            std::fs::read(&archive)?,
        )
        .await
    {
        Ok(response) => response,
        Err(error) => {
            if let Some(current) = push_conflict(&error) {
                let (_directory, remote_archive) =
                    download_to_file(client, &current.project_id, root).await?;
                let path = conflict_copy(&remote_archive, root, &current)?;
                return Ok(SyncOutcome {
                    status: SyncStatus::Conflict,
                    message:
                        "The desktop changed while this project was offline. Both copies are kept."
                            .into(),
                    local_revision: local.revision.clone(),
                    remote_revision: current.revision,
                    conflict_path: Some(path),
                });
            }
            return Err(error);
        }
    };
    let state = state_for(server_url, &response.manifest, local);
    write_sync_state(root, &state)?;
    Ok(SyncOutcome {
        status: SyncStatus::Pushed,
        message: format!(
            "Pushed to the desktop. Previous desktop copy: {}",
            response.backup
        ),
        local_revision: local.revision.clone(),
        remote_revision: response.manifest.revision,
        conflict_path: None,
    })
}

async fn conflict(
    client: &SyncClient,
    root: &Path,
    local: &ProjectManifest,
    remote: &ProjectManifest,
) -> Result<SyncOutcome> {
    let (_directory, archive) = download_to_file(client, &remote.project_id, root).await?;
    let path = conflict_copy(&archive, root, remote)?;
    Ok(SyncOutcome {
        status: SyncStatus::Conflict,
        message:
            "Both devices changed this project. The desktop copy was saved as a separate project."
                .into(),
        local_revision: local.revision.clone(),
        remote_revision: remote.revision.clone(),
        conflict_path: Some(path),
    })
}

pub async fn sync_project(
    client: &SyncClient,
    server_url: &str,
    root: &Path,
    open_project: Option<&Path>,
) -> Result<SyncOutcome> {
    let state = read_sync_state(root)?.ok_or(SyncError::NotPaired)?;
    if state.server_url != server_url {
        return Err(SyncError::Protocol(
            "project is linked to a different sync host".into(),
        ));
    }
    let local = manifest_for_root(root)?;
    let remote = client.manifest(&state.remote_project_id).await?;
    if remote.project_id != state.remote_project_id {
        return Err(SyncError::Protocol(
            "remote project identity changed".into(),
        ));
    }

    if local.revision == remote.revision {
        write_sync_state(root, &state_for(server_url, &remote, &local))?;
        return Ok(SyncOutcome {
            status: SyncStatus::UpToDate,
            message: "Already up to date.".into(),
            local_revision: local.revision,
            remote_revision: remote.revision,
            conflict_path: None,
        });
    }

    let local_changed = state.last_local_revision != local.revision;
    let remote_changed = state.last_remote_revision != remote.revision;
    if !local_changed && !remote_changed {
        return Ok(SyncOutcome {
            status: SyncStatus::UpToDate,
            message: "Already up to date.".into(),
            local_revision: local.revision,
            remote_revision: remote.revision,
            conflict_path: None,
        });
    }
    if local_changed && !remote_changed {
        return push(client, server_url, root, &local, &remote).await;
    }
    if !local_changed && remote_changed {
        if let Some(open) = open_project
            && same_path(open, root)
        {
            return Err(SyncError::Protocol(
                "close this project before pulling changes".into(),
            ));
        }
        return pull(client, server_url, root, &remote).await;
    }
    conflict(client, root, &local, &remote).await
}

pub async fn link_project(
    client: &SyncClient,
    server_url: &str,
    root: &Path,
    remote_id: &str,
    direction: &str,
    open_project: Option<&Path>,
) -> Result<SyncOutcome> {
    let local = manifest_for_root(root)?;
    let remote = client.manifest(remote_id).await?;
    if local.project_id != remote.project_id {
        return Err(SyncError::Protocol(
            "local and desktop projects have different identities".into(),
        ));
    }
    match direction {
        "pull" => {
            if let Some(open) = open_project
                && same_path(open, root)
            {
                return Err(SyncError::Protocol(
                    "close this project before pulling changes".into(),
                ));
            }
            let (_directory, archive) = download_to_file(client, remote_id, root).await?;
            let replaced = replace_with_bundle(root, &archive)?;
            let applied = manifest_for_root(root)?;
            let state = state_for(server_url, &remote, &applied);
            write_sync_state(root, &state)?;
            Ok(SyncOutcome {
                status: SyncStatus::Pulled,
                message: format!(
                    "Pulled the desktop copy. Previous copy: {}",
                    replaced.backup
                ),
                local_revision: remote.revision.clone(),
                remote_revision: remote.revision,
                conflict_path: None,
            })
        }
        "push" => push(client, server_url, root, &local, &remote).await,
        _ => Err(SyncError::Protocol("unknown link direction".into())),
    }
}

fn project_folder_name(title: &str) -> String {
    let mut name = String::new();
    let mut dash = false;
    for character in title.chars() {
        if character.is_ascii_alphanumeric() {
            name.push(character);
            dash = false;
        } else if !dash && !name.is_empty() {
            name.push('-');
            dash = true;
        }
    }
    let name = name.trim_matches('-');
    if name.is_empty() {
        "Project".into()
    } else {
        name.to_string()
    }
}

pub async fn download_project(
    client: &SyncClient,
    server_url: &str,
    remote_id: &str,
    projects_root: &Path,
) -> Result<(PathBuf, ProjectManifest)> {
    let remote = client.manifest(remote_id).await?;
    let (_directory, archive) = download_to_file(client, remote_id, projects_root).await?;
    std::fs::create_dir_all(projects_root)?;
    let base = project_folder_name(&remote.title);
    let mut destination = projects_root.join(&base);
    let mut suffix = 2;
    while destination.exists() {
        destination = projects_root.join(format!("{base}-{suffix}"));
        suffix += 1;
    }
    import_bundle(&archive, &destination)?;
    let local = manifest_for_root(&destination)?;
    write_sync_state(&destination, &state_for(server_url, &remote, &local))?;
    Ok((destination, remote))
}

fn visible_local_projects(root: &Path) -> Vec<(PathBuf, String, String)> {
    list_projects(root)
        .into_iter()
        .filter_map(|summary| {
            let path = PathBuf::from(&summary.path);
            if read_conflict_marker(&path).ok().flatten().is_some() {
                return None;
            }
            Some((path, summary.title, summary.id))
        })
        .collect()
}

async fn publish_new_project(
    client: &SyncClient,
    server_url: &str,
    root: &Path,
    project_id: &str,
) -> Result<SyncOutcome> {
    let local = manifest_for_root(root)?;
    if local.project_id != project_id {
        return Err(SyncError::Protocol(
            "local project identity changed during sync".into(),
        ));
    }
    let directory = tempdir_near(root)?;
    let archive = directory.path().join("project.istorya.zip");
    let project = Project::open(root)?;
    export_bundle(&project, &archive)?;
    let response = client
        .create_project(&local.project_id, std::fs::read(&archive)?)
        .await?;
    let state = state_for(server_url, &response.manifest, &local);
    write_sync_state(root, &state)?;
    Ok(SyncOutcome {
        status: SyncStatus::Pushed,
        message: format!("Created {} on the desktop.", local.title),
        local_revision: local.revision,
        remote_revision: response.manifest.revision,
        conflict_path: None,
    })
}

pub async fn sync_all_projects(
    client: &SyncClient,
    server_url: &str,
    projects_root: &Path,
    open_project: Option<&Path>,
) -> Result<Vec<SyncAllOutcome>> {
    let remote_projects = client.projects().await?;
    let mut remote_ids: HashSet<String> = remote_projects
        .iter()
        .map(|project| project.project_id.clone())
        .collect();
    let local_before = visible_local_projects(projects_root);
    let local_ids: HashSet<String> = local_before.iter().map(|(_, _, id)| id.clone()).collect();
    let mut outcomes = Vec::new();
    let mut downloaded = HashSet::new();

    for remote in &remote_projects {
        if local_ids.contains(&remote.project_id) {
            continue;
        }
        match download_project(client, server_url, &remote.project_id, projects_root).await {
            Ok((path, manifest)) => {
                downloaded.insert(path.clone());
                outcomes.push(SyncAllOutcome {
                    path,
                    title: manifest.title.clone(),
                    result: Ok(SyncOutcome {
                        status: SyncStatus::Downloaded,
                        message: format!("Downloaded {} from the desktop.", manifest.title),
                        local_revision: manifest.revision.clone(),
                        remote_revision: manifest.revision,
                        conflict_path: None,
                    }),
                });
            }
            Err(error) => outcomes.push(SyncAllOutcome {
                path: PathBuf::new(),
                title: remote.title.clone(),
                result: Err(error),
            }),
        }
    }

    for (path, title, project_id) in visible_local_projects(projects_root) {
        if downloaded.contains(&path) {
            continue;
        }
        if read_sync_state(&path)?.is_some() {
            let result = sync_project(client, server_url, &path, open_project).await;
            outcomes.push(SyncAllOutcome {
                path,
                title,
                result,
            });
            continue;
        }
        if remote_ids.contains(&project_id) {
            outcomes.push(SyncAllOutcome {
                path,
                title,
                result: Err(SyncError::Protocol(
                    "this project already exists on the desktop; link it in Desktop sync".into(),
                )),
            });
            continue;
        }
        let result = publish_new_project(client, server_url, &path, &project_id).await;
        if result.is_ok() {
            remote_ids.insert(project_id);
        }
        outcomes.push(SyncAllOutcome {
            path,
            title,
            result,
        });
    }
    Ok(outcomes)
}
