#![cfg(not(target_os = "android"))]

use chrono::Utc;
use istorya_core::project::Project;
use istorya_core::sync::{
    ConflictMarker, ProjectSyncState, export_bundle, import_bundle, read_sync_state,
    write_conflict_marker, write_sync_state,
};
use istorya_sync::review::{
    ConflictResolutionInput, list_conflicts, resolve_conflict, review_conflict,
};
use std::path::Path;
use tempfile::TempDir;

fn chapter_id(project: &Project) -> String {
    project
        .snapshot()
        .books
        .first()
        .unwrap()
        .chapters
        .first()
        .unwrap()
        .id
        .clone()
}

fn write_text(root: &Path, text: &str) {
    let project = Project::open(root).unwrap();
    let id = chapter_id(&project);
    project.save_document(&id, text, false).unwrap();
}

#[test]
fn conflict_review_compares_resolves_and_removes_the_copy() {
    let workspace = TempDir::new().unwrap();
    let projects = workspace.path().join("projects");
    std::fs::create_dir_all(&projects).unwrap();
    let local_root = projects.join("Road");
    let local = Project::create(&local_root, "Road", "Tester").unwrap();
    let id = chapter_id(&local);
    local
        .save_document(&id, "# Chapter One\n\nlocal text", false)
        .unwrap();

    let archive = workspace.path().join("road.istorya.zip");
    export_bundle(&Project::open(&local_root).unwrap(), &archive).unwrap();
    write_sync_state(
        &local_root,
        &ProjectSyncState {
            server_url: "https://192.0.2.1:1234".into(),
            remote_project_id: local.manifest().project_id.to_string(),
            last_local_revision: "local-before-conflict".into(),
            last_remote_revision: "remote-before-conflict".into(),
            last_synced_at: Utc::now(),
            last_error: None,
        },
    )
    .unwrap();
    let conflict_root = projects.join("Road (conflict 20260101T000000)");
    import_bundle(&archive, &conflict_root).unwrap();
    write_text(&conflict_root, "# Chapter One\n\ndesktop text");
    write_conflict_marker(
        &conflict_root,
        &ConflictMarker {
            source_path: local_root.to_string_lossy().into_owned(),
            source_project_id: local.manifest().project_id.to_string(),
            remote_project_id: local.manifest().project_id.to_string(),
            remote_revision: "remote-revision".into(),
            created_at: Utc::now(),
        },
    )
    .unwrap();

    let conflicts = list_conflicts(&projects).unwrap();
    assert_eq!(conflicts.len(), 1);
    assert_eq!(conflicts[0].title, "Road");

    let review = review_conflict(&projects, &conflict_root).unwrap();
    assert_eq!(review.source_path, local_root.to_string_lossy());
    assert_eq!(review.documents.len(), 1);
    let document = &review.documents[0];
    assert_eq!(
        document.local.as_deref(),
        Some("# Chapter One\n\nlocal text")
    );
    assert_eq!(
        document.remote.as_deref(),
        Some("# Chapter One\n\ndesktop text")
    );

    let report = resolve_conflict(
        &projects,
        &conflict_root,
        vec![ConflictResolutionInput {
            document_id: id.clone(),
            content: document.remote.clone().unwrap(),
            source: "remote".into(),
        }],
        true,
    )
    .unwrap();
    assert_eq!(report.resolved_documents, 1);
    assert!(report.removed);
    assert!(!conflict_root.exists());
    assert!(Path::new(&report.record_path).is_file());
    let state = read_sync_state(&local_root).unwrap().unwrap();
    assert_eq!(state.last_remote_revision, "remote-revision");
    assert_eq!(state.last_local_revision, "local-before-conflict");
    assert_eq!(
        Project::open(&local_root)
            .unwrap()
            .read_document(&id)
            .unwrap()
            .content,
        "# Chapter One\n\ndesktop text"
    );
}

#[cfg(unix)]
#[test]
fn conflict_paths_keep_the_projects_root_used_for_listing() {
    use istorya_core::project::list_projects;
    use std::os::unix::fs::symlink;

    let workspace = TempDir::new().unwrap();
    let projects = workspace.path().join("projects");
    std::fs::create_dir_all(&projects).unwrap();
    let local_root = projects.join("Road");
    Project::create(&local_root, "Road", "Tester").unwrap();
    let archive = workspace.path().join("road.istorya.zip");
    export_bundle(&Project::open(&local_root).unwrap(), &archive).unwrap();
    let conflict_root = projects.join("Road (conflict 20260101T000000)");
    import_bundle(&archive, &conflict_root).unwrap();
    write_conflict_marker(
        &conflict_root,
        &ConflictMarker {
            source_path: local_root.to_string_lossy().into_owned(),
            source_project_id: Project::open(&local_root)
                .unwrap()
                .manifest()
                .project_id
                .to_string(),
            remote_project_id: Project::open(&local_root)
                .unwrap()
                .manifest()
                .project_id
                .to_string(),
            remote_revision: "remote".into(),
            created_at: Utc::now(),
        },
    )
    .unwrap();
    let alias = workspace.path().join("alias");
    symlink(&projects, &alias).unwrap();

    let listed = list_projects(&alias);
    let conflicts = list_conflicts(&alias).unwrap();
    assert_eq!(conflicts.len(), 1);
    assert!(Path::new(&conflicts[0].path).starts_with(&alias));
    assert!(
        listed
            .iter()
            .any(|project| project.path == conflicts[0].path)
    );
}

#[test]
fn conflict_review_rejects_a_source_outside_the_projects_folder() {
    let workspace = TempDir::new().unwrap();
    let projects = workspace.path().join("projects");
    std::fs::create_dir_all(&projects).unwrap();
    let local_root = projects.join("Road");
    let local = Project::create(&local_root, "Road", "Tester").unwrap();
    let conflict_root = projects.join("Road (conflict outside)");
    let archive = workspace.path().join("road.istorya.zip");
    export_bundle(&Project::open(&local_root).unwrap(), &archive).unwrap();
    import_bundle(&archive, &conflict_root).unwrap();
    write_conflict_marker(
        &conflict_root,
        &ConflictMarker {
            source_path: workspace.path().to_string_lossy().into_owned(),
            source_project_id: local.manifest().project_id.to_string(),
            remote_project_id: local.manifest().project_id.to_string(),
            remote_revision: "remote".into(),
            created_at: Utc::now(),
        },
    )
    .unwrap();

    let error = review_conflict(&projects, &conflict_root).unwrap_err();
    assert!(error.to_string().contains("outside"));
}
