use istorya_core::map::{NewMapFeatureInput, NewMapInput, NewMapMarkerInput, UpdateMapMarkerInput};
use istorya_core::project::Project;
use istorya_core::wiki::NewEntityInput;
use serde_json::json;
use tempfile::tempdir;

fn create_project(dir: &std::path::Path) -> Project {
    Project::create(&dir.join("Salt Road"), "The Salt Road", "A. Writer").unwrap()
}

fn type_id(project: &Project, name: &str) -> String {
    project
        .entity_types()
        .unwrap()
        .into_iter()
        .find(|entity_type| entity_type.name == name)
        .unwrap()
        .id
}

#[test]
fn reader_maps_hide_hidden_entities_and_author_only_markers() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let profile = project.reader_profiles().unwrap()[0].clone();
    let location_type = type_id(&project, "Location");

    let ford = project
        .create_entity(&NewEntityInput {
            type_id: location_type.clone(),
            name: "North Ford".into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap();
    let hidden = project
        .create_entity(&NewEntityInput {
            type_id: type_id(&project, "Character"),
            name: "Hidden Camp".into(),
            summary: None,
            aliases: None,
            visibility: Some("author_only".into()),
            fields: None,
        })
        .unwrap();

    let south = project
        .create_entity(&NewEntityInput {
            type_id: type_id(&project, "Location"),
            name: "South Gate".into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap();
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(
            &chapter_id,
            "Mara reaches North Ford and asks about South Gate.",
            false,
        )
        .unwrap();

    let map = project
        .create_map(&NewMapInput {
            title: "The Salt Road".into(),
            width: Some(1200.0),
            height: Some(800.0),
            parent_map_id: None,
            template: None,
        })
        .unwrap();
    assert_eq!(map.width, 1200.0);

    project
        .create_map_marker(&NewMapMarkerInput {
            map_id: map.id.clone(),
            layer_id: None,
            entity_id: Some(ford.id.clone()),
            label: None,
            x: 100.0,
            y: 120.0,
            visibility: None,
            reveal: None,
        })
        .unwrap();
    project
        .create_map_marker(&NewMapMarkerInput {
            map_id: map.id.clone(),
            layer_id: None,
            entity_id: Some(hidden.id.clone()),
            label: None,
            x: 300.0,
            y: 320.0,
            visibility: None,
            reveal: None,
        })
        .unwrap();
    project
        .create_map_marker(&NewMapMarkerInput {
            map_id: map.id.clone(),
            layer_id: None,
            entity_id: None,
            label: Some("Secret crossing".into()),
            x: 500.0,
            y: 520.0,
            visibility: Some("author_only".into()),
            reveal: None,
        })
        .unwrap();

    let image = vec![137, 80, 78, 71, 13, 10, 26, 10];
    let with_background = project
        .set_map_background(&map.id, "salt-road.png", &image)
        .unwrap();
    assert!(with_background.background_path.is_some());
    let (mime, stored) = project.map_background(&map.id).unwrap();
    assert_eq!(mime, "image/png");
    assert_eq!(stored, image);
    let cleared = project.clear_map_background(&map.id).unwrap();
    assert!(cleared.background_path.is_none());

    project
        .create_map_marker(&NewMapMarkerInput {
            map_id: map.id.clone(),
            layer_id: None,
            entity_id: None,
            label: Some("Late camp".into()),
            x: 700.0,
            y: 600.0,
            visibility: Some("progression_locked".into()),
            reveal: Some(json!({ "chapter": chapter_id })),
        })
        .unwrap();

    let layer = project.create_map_layer(&map.id, "Secrets").unwrap();
    project
        .create_map_marker(&NewMapMarkerInput {
            map_id: map.id.clone(),
            layer_id: Some(layer.id.clone()),
            entity_id: None,
            label: Some("Layer camp".into()),
            x: 800.0,
            y: 400.0,
            visibility: None,
            reveal: None,
        })
        .unwrap();
    project
        .update_map_layer(&layer.id, Some("Secrets"), Some(false))
        .unwrap();
    let tuned = project
        .set_map_layer_properties(&layer.id, Some(0.5), Some(true))
        .unwrap();
    assert_eq!(tuned.opacity, 0.5);
    assert!(tuned.locked);
    let duplicated = project.duplicate_map_layer(&layer.id).unwrap();
    assert_eq!(duplicated.opacity, 0.5);
    assert!(duplicated.locked);
    assert_eq!(
        project
            .map(&map.id)
            .unwrap()
            .layers
            .iter()
            .position(|item| item.id == duplicated.id),
        Some(2)
    );
    let moved = project.move_map_layer(&duplicated.id, -1).unwrap();
    assert_eq!(
        moved.iter().position(|item| item.id == duplicated.id),
        Some(1)
    );
    assert_eq!(moved.iter().position(|item| item.id == layer.id), Some(2));
    let copied_markers = project
        .map(&map.id)
        .unwrap()
        .markers
        .into_iter()
        .filter(|marker| marker.layer_id.as_deref() == Some(duplicated.id.as_str()))
        .map(|marker| marker.id)
        .collect::<Vec<_>>();
    for marker_id in copied_markers {
        project.delete_map_marker(&marker_id).unwrap();
    }
    project.delete_map_layer(&duplicated.id).unwrap();
    project
        .create_map_feature(&NewMapFeatureInput {
            map_id: map.id.clone(),
            layer_id: None,
            kind: "road".into(),
            label: Some("Salt road".into()),
            points: vec![[50.0, 50.0], [400.0, 300.0]],
            color: None,
            visibility: None,
            reveal: None,
            texture: None,
            pressure: None,
        })
        .unwrap();
    project
        .create_map_feature(&NewMapFeatureInput {
            map_id: map.id.clone(),
            layer_id: Some(layer.id.clone()),
            kind: "terrain".into(),
            label: Some("Hidden hills".into()),
            points: vec![[600.0, 100.0], [700.0, 200.0], [600.0, 300.0]],
            color: None,
            visibility: None,
            reveal: None,
            texture: None,
            pressure: None,
        })
        .unwrap();

    let author = project.map(&map.id).unwrap();
    assert_eq!(author.markers.len(), 5);
    assert!(
        author
            .markers
            .iter()
            .any(|marker| marker.entity_name.as_deref() == Some("North Ford"))
    );

    let reader = project.reader_map(&profile.id, &map.id).unwrap();
    assert_eq!(reader.markers.len(), 1);
    assert_eq!(reader.markers[0].label, "North Ford");
    assert_eq!(reader.features.len(), 1);
    assert_eq!(reader.features[0].label, "Salt road");

    let report = project.spoiler_report(&profile.id, 200).unwrap();
    assert!(report.iter().any(|entry| {
        entry.subject_type == "marker" && entry.label == "Secret crossing" && !entry.visible
    }));
    assert!(report.iter().any(|entry| {
        entry.subject_type == "marker" && entry.label == "North Ford" && entry.visible
    }));
    assert!(report.iter().any(|entry| {
        entry.subject_type == "feature" && entry.label == "Hidden hills" && !entry.visible
    }));

    let continuity = project.map_continuity().unwrap();
    assert!(continuity.iter().any(|issue| {
        issue.code == "marker_not_place" && issue.entity_id.as_deref() == Some(hidden.id.as_str())
    }));
    assert!(continuity.iter().any(|issue| {
        issue.code == "place_without_marker"
            && issue.entity_id.as_deref() == Some(south.id.as_str())
    }));

    let unlinked = author
        .markers
        .iter()
        .find(|marker| marker.entity_id.is_none())
        .expect("unlinked marker")
        .id
        .clone();
    let linked = project
        .update_map_marker(
            &unlinked,
            &UpdateMapMarkerInput {
                entity_id: Some(hidden.id.clone()),
                ..Default::default()
            },
        )
        .unwrap();
    assert_eq!(linked.entity_id.as_deref(), Some(hidden.id.as_str()));
    assert_eq!(linked.entity_name.as_deref(), Some(hidden.name.as_str()));
    let unlinked_again = project
        .update_map_marker(
            &unlinked,
            &UpdateMapMarkerInput {
                entity_id: Some(String::new()),
                ..Default::default()
            },
        )
        .unwrap();
    assert!(unlinked_again.entity_id.is_none());
    assert!(unlinked_again.entity_name.is_none());

    let snapshot = project
        .create_map_snapshot(&map.id, "Before edits")
        .unwrap();
    assert_eq!(snapshot.marker_count, 5);
    let saved_view = project.map_snapshot(&snapshot.id).unwrap();
    assert_eq!(saved_view.markers.len(), 5);
    assert_eq!(saved_view.features.len(), 2);
    let layer_marker = author
        .markers
        .iter()
        .find(|marker| marker.layer_id.as_deref() == Some(layer.id.as_str()))
        .expect("layer marker")
        .id
        .clone();
    project
        .update_map_layer(&layer.id, Some("Changed"), Some(true))
        .unwrap();
    project
        .set_map_layer_properties(&layer.id, Some(1.0), Some(false))
        .unwrap();
    project.delete_map_marker(&layer_marker).unwrap();
    let restored_layer = project
        .restore_map_layer_from_snapshot(&snapshot.id, &layer.id)
        .unwrap();
    let restored_metadata = restored_layer
        .layers
        .iter()
        .find(|item| item.id == layer.id)
        .unwrap();
    assert_eq!(restored_metadata.title, "Secrets");
    assert!(!restored_metadata.visible);
    assert!((restored_metadata.opacity - 0.5).abs() < 1e-6);
    assert!(restored_metadata.locked);
    assert!(
        restored_layer
            .markers
            .iter()
            .any(|marker| marker.id == layer_marker)
    );
    assert_eq!(restored_layer.markers.len(), 5);
    project.delete_map_marker(&author.markers[0].id).unwrap();
    assert_eq!(project.map(&map.id).unwrap().markers.len(), 4);
    let restored = project.restore_map_snapshot(&snapshot.id).unwrap();
    assert_eq!(restored.markers.len(), 5);
    assert_eq!(restored.features.len(), 2);
    assert_eq!(project.map_snapshots(&map.id).unwrap().len(), 1);
    project.delete_map_snapshot(&snapshot.id).unwrap();
    assert!(project.map_snapshots(&map.id).unwrap().is_empty());

    let mut replaced_state = project.map(&map.id).unwrap();
    replaced_state.markers.truncate(1);
    let replaced = project.replace_map_state(&map.id, replaced_state).unwrap();
    assert_eq!(replaced.markers.len(), 1);

    project.delete_map(&map.id).unwrap();
    assert!(project.maps().unwrap().is_empty());
    assert!(project.map(&map.id).is_err());
}

#[test]
fn map_feature_textures_validate_and_survive_updates() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let map = project
        .create_map(&NewMapInput {
            title: "Textured".into(),
            width: Some(800.0),
            height: Some(600.0),
            parent_map_id: None,
            template: None,
        })
        .unwrap();
    let feature = project
        .create_map_feature(&NewMapFeatureInput {
            map_id: map.id.clone(),
            layer_id: Some(map.layers[0].id.clone()),
            kind: "terrain".into(),
            label: Some("Forest".into()),
            points: vec![[50.0, 50.0], [250.0, 80.0], [180.0, 260.0]],
            color: Some("#4f7a52".into()),
            visibility: None,
            reveal: None,
            texture: Some("grass".into()),
            pressure: Some(0.8),
        })
        .unwrap();
    assert_eq!(feature.texture, "grass");
    assert!(
        project
            .create_map_feature(&NewMapFeatureInput {
                map_id: map.id.clone(),
                layer_id: Some(map.layers[0].id.clone()),
                kind: "terrain".into(),
                label: None,
                points: vec![[50.0, 50.0], [250.0, 80.0], [180.0, 260.0]],
                color: None,
                visibility: None,
                reveal: None,
                texture: Some("invalid".into()),
                pressure: None,
            })
            .is_err()
    );
    let updated = project
        .update_map_feature(
            &feature.id,
            &istorya_core::map::UpdateMapFeatureInput {
                texture: Some("dots".into()),
                ..Default::default()
            },
        )
        .unwrap();
    assert_eq!(updated.texture, "dots");
    assert_eq!(updated.pressure, 0.8);
    assert!(
        project
            .update_map_feature(
                &feature.id,
                &istorya_core::map::UpdateMapFeatureInput {
                    pressure: Some(1.5),
                    ..Default::default()
                },
            )
            .is_err()
    );
    let pressured = project
        .update_map_feature(
            &feature.id,
            &istorya_core::map::UpdateMapFeatureInput {
                pressure: Some(0.2),
                ..Default::default()
            },
        )
        .unwrap();
    assert_eq!(pressured.pressure, 0.2);
    let snapshot = project.create_map_snapshot(&map.id, "Textures").unwrap();
    let duplicated = project.duplicate_map_layer(&map.layers[0].id).unwrap();
    let copied = project
        .map(&map.id)
        .unwrap()
        .features
        .into_iter()
        .find(|item| item.layer_id.as_deref() == Some(duplicated.id.as_str()))
        .expect("duplicated feature");
    assert_eq!(copied.texture, "dots");
    let restored = project.restore_map_snapshot(&snapshot.id).unwrap();
    assert_eq!(restored.features[0].texture, "dots");
    assert_eq!(restored.features[0].pressure, 0.2);
}

#[test]
fn map_templates_seed_layers_and_grid_defaults() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let city = project
        .create_map(&NewMapInput {
            title: "Harbor".into(),
            width: None,
            height: None,
            parent_map_id: None,
            template: Some("city".into()),
        })
        .unwrap();
    assert_eq!(
        city.layers
            .iter()
            .map(|layer| layer.title.as_str())
            .collect::<Vec<_>>(),
        vec!["Districts", "Streets", "Landmarks"]
    );
    assert_eq!(city.grid["size"], 20);
    assert_eq!(city.grid["scale"], 50);
    assert_eq!(city.grid["unit"], "m");

    let regional = project
        .create_map(&NewMapInput {
            title: "Region".into(),
            width: None,
            height: None,
            parent_map_id: None,
            template: Some("regional".into()),
        })
        .unwrap();
    assert_eq!(regional.layers.len(), 4);
    assert_eq!(regional.grid["unit"], "km");

    let blank = project
        .create_map(&NewMapInput {
            title: "Blank".into(),
            width: None,
            height: None,
            parent_map_id: None,
            template: None,
        })
        .unwrap();
    assert_eq!(blank.layers.len(), 1);
    assert_eq!(blank.layers[0].title, "Base");

    assert!(
        project
            .create_map(&NewMapInput {
                title: "Invalid".into(),
                width: None,
                height: None,
                parent_map_id: None,
                template: Some("unknown".into()),
            })
            .is_err()
    );
}

#[test]
fn map_layers_store_blend_modes_and_group_names() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let map = project
        .create_map(&NewMapInput {
            title: "Layered".into(),
            width: Some(800.0),
            height: Some(600.0),
            parent_map_id: None,
            template: None,
        })
        .unwrap();
    let layer = project.create_map_layer(&map.id, "Water").unwrap();
    assert_eq!(layer.blend_mode, "normal");
    assert_eq!(layer.group_name, "");

    let updated = project
        .set_map_layer_appearance(&layer.id, Some("multiply"), Some("Terrain"))
        .unwrap();
    assert_eq!(updated.blend_mode, "multiply");
    assert_eq!(updated.group_name, "Terrain");
    assert!(
        project
            .set_map_layer_appearance(&layer.id, Some("invalid"), None)
            .is_err()
    );
    assert!(
        project
            .set_map_layer_appearance(&layer.id, None, Some(&"x".repeat(81)))
            .is_err()
    );

    let persisted = project
        .map(&map.id)
        .unwrap()
        .layers
        .into_iter()
        .find(|item| item.id == layer.id)
        .unwrap();
    assert_eq!(persisted.blend_mode, "multiply");
    assert_eq!(persisted.group_name, "Terrain");

    let duplicate = project.duplicate_map_layer(&layer.id).unwrap();
    assert_eq!(duplicate.blend_mode, "multiply");
    assert_eq!(duplicate.group_name, "Terrain");

    let snapshot = project.create_map_snapshot(&map.id, "Appearance").unwrap();
    project
        .set_map_layer_appearance(&layer.id, Some("screen"), Some("Edited"))
        .unwrap();
    let restored = project
        .restore_map_layer_from_snapshot(&snapshot.id, &layer.id)
        .unwrap();
    let restored_layer = restored
        .layers
        .iter()
        .find(|item| item.id == layer.id)
        .unwrap();
    assert_eq!(restored_layer.blend_mode, "multiply");
    assert_eq!(restored_layer.group_name, "Terrain");
}
