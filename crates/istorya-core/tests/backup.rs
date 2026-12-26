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
