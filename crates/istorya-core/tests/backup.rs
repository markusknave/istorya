use std::fs::File;
use std::io::Write;
use std::time::{Duration, SystemTime};

use istorya_core::project::Project;
use tempfile::tempdir;

#[test]
fn full_backups_are_scheduled_purged_and_importable() {
    let dir = tempdir().unwrap();
    let project =
        Project::create(&dir.path().join("Salt Road"), "The Salt Road", "A. Writer").unwrap();
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter, "A road through the salt.", false)
        .unwrap();

    let default = project.backup_policy().unwrap();
    assert_eq!(default.interval_minutes, 0);
    assert_eq!(default.retention_days, 30);
    let policy = project.set_backup_policy(60, 1).unwrap();
    assert_eq!(policy.interval_minutes, 60);

    let first = project.run_full_backup().unwrap();
    assert!(std::path::Path::new(&first).is_file());
    assert_eq!(project.backup_entries().unwrap().len(), 1);
    assert!(project.maybe_run_full_backup().unwrap().is_none());
    project
        .db()
        .connection()
        .execute(
            "UPDATE backup_policy SET last_backup_at = '2000-01-01T00:00:00Z' WHERE id = 1",
            [],
        )
        .unwrap();
    assert!(project.maybe_run_full_backup().unwrap().is_some());
    assert_eq!(project.backup_entries().unwrap().len(), 2);
    assert!(project.maybe_run_full_backup().unwrap().is_none());

    let preview = project
        .preview_full_backup(std::path::Path::new(&first))
        .unwrap();
    assert_eq!(preview.backup_title, "The Salt Road");
    assert_eq!(preview.current_title, preview.backup_title);
    assert_eq!(preview.backup_chapters, preview.current_chapters);
    assert_eq!(preview.backup_scenes, preview.current_scenes);
    assert_eq!(preview.backup_words, preview.current_words);
    assert_eq!(preview.backup_entities, preview.current_entities);
    assert_eq!(preview.backup_maps, preview.current_maps);

    let restore_path = dir.path().join("Restored copy");
    assert!(
        project
            .restore_full_backup(std::path::Path::new(&first), &project.root().join("inside"))
            .is_err()
    );
    let restored = project
        .restore_full_backup(std::path::Path::new(&first), &restore_path)
        .unwrap();
    assert!(std::path::Path::new(&restored).is_dir());
    let restored_project = Project::open(std::path::Path::new(&restored)).unwrap();
    assert_eq!(
        restored_project
            .read_document(&restored_project.snapshot().books[0].chapters[0].id)
            .unwrap()
            .content,
        "A road through the salt."
    );

    let imported_path = dir.path().join("Imported");
    Project::import_portable_package(std::path::Path::new(&first), &imported_path).unwrap();
    let imported = Project::open(&imported_path).unwrap();
    let imported_chapter = imported.snapshot().books[0].chapters[0].id.clone();
    assert_eq!(
        imported.read_document(&imported_chapter).unwrap().content,
        "A road through the salt."
    );

    let old = project.root().join(".istorya/backups/full-old.istorya.zip");
    File::create(&old).unwrap().write_all(b"old").unwrap();
    let old_time = SystemTime::now() - Duration::from_secs(60 * 60 * 24 * 10);
    let file = std::fs::OpenOptions::new().write(true).open(&old).unwrap();
    file.set_times(std::fs::FileTimes::new().set_modified(old_time))
        .unwrap();
    project.set_backup_policy(60, 1).unwrap();
    assert!(!old.exists());
}

#[test]
fn encrypted_full_backups_require_the_password() {
    let dir = tempdir().unwrap();
    let project =
        Project::create(&dir.path().join("Salt Road"), "The Salt Road", "A. Writer").unwrap();
    let archive = project
        .run_full_backup_with_password(Some("correct horse"))
        .unwrap();
    let archive_path = std::path::Path::new(&archive);

    assert!(project.preview_full_backup(archive_path).is_err());
    assert!(
        project
            .preview_full_backup_with_password(archive_path, Some("wrong"))
            .is_err()
    );
    let preview = project
        .preview_full_backup_with_password(archive_path, Some("correct horse"))
        .unwrap();
    assert_eq!(preview.backup_title, "The Salt Road");

    let wrong_destination = dir.path().join("Wrong");
    assert!(
        project
            .restore_full_backup_with_password(archive_path, &wrong_destination, Some("wrong"))
            .is_err()
    );
    let destination = dir.path().join("Restored");
    project
        .restore_full_backup_with_password(archive_path, &destination, Some("correct horse"))
        .unwrap();
    let restored = Project::open(&destination).unwrap();
    assert_eq!(restored.manifest().title, "The Salt Road");
}
