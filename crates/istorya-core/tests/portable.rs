use istorya_core::project::Project;
use istorya_core::wiki::NewEntityInput;
use tempfile::tempdir;

#[test]
fn portable_package_round_trips_manuscript_database_and_assets() {
    let dir = tempdir().unwrap();
    let project =
        Project::create(&dir.path().join("Salt Road"), "The Salt Road", "A. Writer").unwrap();
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter, "# Opening\n\nThe salt road begins.", false)
        .unwrap();
    let character_type = project
        .entity_types()
        .unwrap()
        .into_iter()
        .find(|entity_type| entity_type.name == "Character")
        .unwrap();
    project
        .create_entity(&NewEntityInput {
            type_id: character_type.id,
            name: "Mara".into(),
            summary: Some("A guide.".into()),
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap();
    std::fs::write(project.root().join("assets").join("map-note.txt"), b"asset").unwrap();

    let archive = dir.path().join("package.istorya.zip");
    project.export_portable_package(Some(&archive)).unwrap();
    assert!(archive.is_file());

    let destination = dir.path().join("Imported");
    Project::import_portable_package(&archive, &destination).unwrap();
    let imported = Project::open(&destination).unwrap();
    let chapter_id = imported.snapshot().books[0].chapters[0].id.clone();
    assert_eq!(
        imported.read_document(&chapter_id).unwrap().content,
        "# Opening\n\nThe salt road begins."
    );
    assert!(
        imported
            .entities(None)
            .unwrap()
            .iter()
            .any(|entity| entity.name == "Mara")
    );
    assert_eq!(
        std::fs::read(imported.root().join("assets").join("map-note.txt")).unwrap(),
        b"asset"
    );
}

#[test]
fn encrypted_portable_package_requires_password() {
    let dir = tempdir().unwrap();
    let project =
        Project::create(&dir.path().join("Salt Road"), "The Salt Road", "A. Writer").unwrap();
    let archive = dir.path().join("protected.istorya.zip");
    assert!(
        project
            .export_portable_package_with_password(Some(&archive), Some("short"))
            .is_err()
    );
    project
        .export_portable_package_with_password(Some(&archive), Some("correct horse"))
        .unwrap();

    let no_password = dir.path().join("NoPassword");
    assert!(Project::import_portable_package(&archive, &no_password).is_err());

    let wrong_password = dir.path().join("WrongPassword");
    assert!(
        Project::import_portable_package_with_password(
            &archive,
            &wrong_password,
            Some("wrong password"),
        )
        .is_err()
    );

    let destination = dir.path().join("Imported");
    Project::import_portable_package_with_password(&archive, &destination, Some("correct horse"))
        .unwrap();
    let imported = Project::open(&destination).unwrap();
    assert_eq!(imported.manifest().title, "The Salt Road");
}

#[cfg(unix)]
#[test]
fn portable_export_skips_symlinks_outside_the_project() {
    let dir = tempdir().unwrap();
    let project =
        Project::create(&dir.path().join("Salt Road"), "The Salt Road", "A. Writer").unwrap();
    let outside = dir.path().join("secret.txt");
    std::fs::write(&outside, b"outside secret").unwrap();
    std::os::unix::fs::symlink(&outside, project.root().join("assets").join("secret.txt")).unwrap();
    let archive = dir.path().join("package.istorya.zip");
    project.export_portable_package(Some(&archive)).unwrap();
    let destination = dir.path().join("Imported");
    Project::import_portable_package(&archive, &destination).unwrap();
    assert!(!destination.join("assets").join("secret.txt").exists());
}
