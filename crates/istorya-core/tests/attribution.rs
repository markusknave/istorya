use istorya_core::attribution::AssetAttributionInput;
use istorya_core::project::Project;
use tempfile::tempdir;

#[test]
fn asset_attributions_upsert_list_delete_and_validate_paths() {
    let dir = tempdir().unwrap();
    let project =
        Project::create(&dir.path().join("Salt Road"), "The Salt Road", "A. Writer").unwrap();
    assert!(project.asset_attributions().unwrap().is_empty());

    std::fs::create_dir_all(project.root().join("assets").join("maps")).unwrap();
    std::fs::write(project.root().join("assets/maps/harbor.png"), b"image").unwrap();
    assert!(project.asset_file_exists("assets\\maps\\harbor.png"));

    let created = project
        .upsert_asset_attribution(&AssetAttributionInput {
            asset_path: "assets\\maps\\harbor.png".into(),
            title: Some("Harbor map".into()),
            author: Some("A. Artist".into()),
            source_url: Some("https://example.test/harbor".into()),
            license: Some("CC BY 4.0".into()),
            notes: Some("Used with permission.".into()),
        })
        .unwrap();
    assert_eq!(created.asset_path, "assets/maps/harbor.png");
    assert_eq!(created.title, "Harbor map");
    assert_eq!(project.asset_attributions().unwrap().len(), 1);

    let updated = project
        .upsert_asset_attribution(&AssetAttributionInput {
            asset_path: "assets/maps/harbor.png".into(),
            title: Some("Harbor chart".into()),
            author: Some("A. Artist".into()),
            source_url: None,
            license: Some("CC BY 4.0".into()),
            notes: None,
        })
        .unwrap();
    assert_eq!(updated.id, created.id);
    assert_eq!(updated.title, "Harbor chart");
    assert_eq!(updated.notes, "");
    assert_eq!(project.asset_attributions().unwrap().len(), 1);

    assert!(
        project
            .upsert_asset_attribution(&AssetAttributionInput {
                asset_path: "".into(),
                ..Default::default()
            })
            .is_err()
    );
    assert!(
        project
            .upsert_asset_attribution(&AssetAttributionInput {
                asset_path: "../outside.png".into(),
                ..Default::default()
            })
            .is_err()
    );
    assert!(
        project
            .upsert_asset_attribution(&AssetAttributionInput {
                asset_path: "/absolute.png".into(),
                ..Default::default()
            })
            .is_err()
    );

    project.delete_asset_attribution(&created.id).unwrap();
    assert!(project.asset_attributions().unwrap().is_empty());
    assert!(project.delete_asset_attribution(&created.id).is_err());
}
