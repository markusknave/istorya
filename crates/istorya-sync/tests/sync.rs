#![cfg(not(target_os = "android"))]

use istorya_core::project::Project;
use istorya_core::sync::read_sync_state;
use istorya_sync::client::{SyncClient, pair, server_url};
use istorya_sync::engine::{download_project, sync_all_projects, sync_project};
use istorya_sync::host::SyncHost;
use istorya_sync::protocol::{SyncOutcome, SyncStatus};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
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

fn read_text(root: &Path) -> String {
    let project = Project::open(root).unwrap();
    let id = chapter_id(&project);
    project.read_document(&id).unwrap().content
}

fn status(outcome: &SyncOutcome) -> &SyncStatus {
    &outcome.status
}

#[test]
fn host_starts_without_an_ambient_tokio_runtime() {
    let workspace = TempDir::new().unwrap();
    let projects = workspace.path().join("projects");
    std::fs::create_dir_all(&projects).unwrap();
    let host = std::thread::spawn(move || {
        SyncHost::start(
            workspace.path().join("host-config"),
            projects,
            Arc::new(Mutex::new(None)),
        )
    })
    .join()
    .unwrap()
    .unwrap();
    assert!(host.status().running);
}

#[tokio::test]
async fn pairs_downloads_pushes_pulls_and_preserves_conflicts() {
    let desktop_root = TempDir::new().unwrap();
    let android_root = TempDir::new().unwrap();
    let desktop_project = Project::create(
        &desktop_root.path().join("Desktop Road"),
        "Desktop Road",
        "Tester",
    )
    .unwrap();
    write_text(desktop_project.root(), "desktop text");

    let host_config = desktop_root.path().join("host-config");
    let host_projects = desktop_root.path().to_path_buf();
    let host = tokio::task::spawn_blocking(move || {
        SyncHost::start(host_config, host_projects, Arc::new(Mutex::new(None)))
    })
    .await
    .unwrap()
    .unwrap();
    host.set_shared_projects(vec![desktop_project.manifest().project_id.to_string()])
        .unwrap();
    let offer = host.start_pairing(Some("127.0.0.1".into())).unwrap();
    let mut tampered = offer.clone();
    tampered.fingerprint = "00".repeat(32);
    let rejected = pair(&tampered, "android-device", "Android").await;
    assert!(
        rejected.is_err(),
        "fingerprint mismatch must reject pairing"
    );
    let paired = pair(&offer, "android-device", "Android").await.unwrap();
    let client = SyncClient::new(&server_url(&offer), &offer.ca_pem, &paired.device_token).unwrap();

    let remote = client.projects().await.unwrap();
    assert_eq!(remote.len(), 1);
    assert_eq!(remote[0].title, "Desktop Road");

    let (downloaded, _remote) = download_project(
        &client,
        &server_url(&offer),
        &remote[0].project_id,
        android_root.path(),
    )
    .await
    .unwrap();
    assert_eq!(read_text(&downloaded), "desktop text");
    assert!(read_sync_state(&downloaded).unwrap().is_some());

    write_text(&downloaded, "android edit");
    let pushed = sync_project(&client, &server_url(&offer), &downloaded, None)
        .await
        .unwrap();
    assert_eq!(status(&pushed), &SyncStatus::Pushed);
    assert_eq!(read_text(desktop_project.root()), "android edit");

    write_text(desktop_project.root(), "desktop edit");
    println!(
        "desktop before pull: {:?}",
        read_text(desktop_project.root())
    );
    println!(
        "remote before pull: {:?}",
        client.manifest(&remote[0].project_id).await.unwrap()
    );
    println!(
        "local before pull: {:?}",
        istorya_core::sync::manifest_for_root(&downloaded).unwrap()
    );
    let pulled = sync_project(&client, &server_url(&offer), &downloaded, None)
        .await
        .unwrap();
    println!("pull outcome: {:?}", pulled);
    println!("local after pull: {:?}", read_text(&downloaded));
    assert_eq!(status(&pulled), &SyncStatus::Pulled);
    assert_eq!(read_text(&downloaded), "desktop edit");

    let steady = sync_project(&client, &server_url(&offer), &downloaded, None)
        .await
        .unwrap();
    assert_eq!(status(&steady), &SyncStatus::UpToDate);

    write_text(&downloaded, "android conflict");
    write_text(desktop_project.root(), "desktop conflict");
    let conflicted = sync_project(&client, &server_url(&offer), &downloaded, None)
        .await
        .unwrap();
    assert_eq!(status(&conflicted), &SyncStatus::Conflict);
    assert_eq!(read_text(&downloaded), "android conflict");
    assert_eq!(read_text(desktop_project.root()), "desktop conflict");
    let conflict_path = PathBuf::from(conflicted.conflict_path.unwrap());
    assert_eq!(read_text(&conflict_path), "desktop conflict");
    let marker = istorya_core::sync::read_conflict_marker(&conflict_path)
        .unwrap()
        .expect("conflict marker");
    assert_eq!(marker.remote_revision, conflicted.remote_revision);
    assert!(read_sync_state(&conflict_path).unwrap().is_none());

    let repeated = sync_project(&client, &server_url(&offer), &downloaded, None)
        .await
        .unwrap();
    assert_eq!(status(&repeated), &SyncStatus::Conflict);
    assert_eq!(
        repeated.conflict_path.as_deref(),
        Some(conflict_path.to_string_lossy().as_ref())
    );
    let conflict_count = std::fs::read_dir(android_root.path())
        .unwrap()
        .flatten()
        .filter(|entry| {
            entry
                .file_name()
                .to_string_lossy()
                .starts_with("Desktop-Road (conflict")
        })
        .count();
    assert_eq!(conflict_count, 1);
}

#[tokio::test]
async fn auto_sync_downloads_all_desktop_projects_and_publishes_android_projects() {
    let desktop_root = TempDir::new().unwrap();
    let android_root = TempDir::new().unwrap();
    let road = Project::create(
        &desktop_root.path().join("Desktop Road"),
        "Desktop Road",
        "Tester",
    )
    .unwrap();
    write_text(road.root(), "desktop road");
    let salt = Project::create(
        &desktop_root.path().join("Desktop Salt"),
        "Desktop Salt",
        "Tester",
    )
    .unwrap();
    write_text(salt.root(), "desktop salt");

    let host_config = desktop_root.path().join("host-config");
    let host_projects = desktop_root.path().to_path_buf();
    let host = tokio::task::spawn_blocking(move || {
        SyncHost::start(host_config, host_projects, Arc::new(Mutex::new(None)))
    })
    .await
    .unwrap()
    .unwrap();
    assert_eq!(host.status().shared_projects.len(), 2);

    let offer = host.start_pairing(Some("127.0.0.1".into())).unwrap();
    let paired = pair(&offer, "android-device", "Android").await.unwrap();
    assert_eq!(paired.projects.len(), 2);
    let client = SyncClient::new(&server_url(&offer), &offer.ca_pem, &paired.device_token).unwrap();
    let server = server_url(&offer);

    let downloaded = sync_all_projects(&client, &server, android_root.path(), None)
        .await
        .unwrap();
    assert_eq!(downloaded.len(), 2);
    assert!(downloaded.iter().all(|item| {
        matches!(
            &item.result,
            Ok(outcome) if outcome.status == SyncStatus::Downloaded
        )
    }));
    let local_road = android_root.path().join("Desktop-Road");
    let local_salt = android_root.path().join("Desktop-Salt");
    assert_eq!(read_text(&local_road), "desktop road");
    assert_eq!(read_text(&local_salt), "desktop salt");

    write_text(&local_road, "android road update");
    let pushed = sync_all_projects(&client, &server, android_root.path(), None)
        .await
        .unwrap();
    let road_outcome = pushed
        .iter()
        .find(|item| item.title == "Desktop Road")
        .unwrap();
    assert!(matches!(
        &road_outcome.result,
        Ok(outcome) if outcome.status == SyncStatus::Pushed
    ));
    assert_eq!(read_text(road.root()), "android road update");

    let android_project = Project::create(
        &android_root.path().join("Android Road"),
        "Android Road",
        "Tester",
    )
    .unwrap();
    write_text(android_project.root(), "android only story");
    let created = sync_all_projects(&client, &server, android_root.path(), None)
        .await
        .unwrap();
    let android_outcome = created
        .iter()
        .find(|item| item.title == "Android Road")
        .expect("new android project sync outcome");
    assert!(
        matches!(
            &android_outcome.result,
            Ok(outcome) if outcome.status == SyncStatus::Pushed
        ),
        "unexpected outcome: {:?}",
        android_outcome.result
    );
    let desktop_android = desktop_root.path().join("Android-Road");
    assert_eq!(read_text(&desktop_android), "android only story");
    assert!(
        host.status()
            .shared_projects
            .contains(&android_project.manifest().project_id.to_string())
    );
}
