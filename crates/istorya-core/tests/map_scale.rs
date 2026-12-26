use std::time::Instant;

use istorya_core::map::{NewMapFeatureInput, NewMapInput, NewMapMarkerInput};
use istorya_core::project::Project;
use tempfile::tempdir;

fn create_project(dir: &std::path::Path) -> Project {
    Project::create(&dir.join("Salt Road"), "The Salt Road", "A. Writer").unwrap()
}

#[test]
fn ten_layers_two_hundred_markers_and_snapshots_stay_interactive() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let map = project
        .create_map(&NewMapInput {
            title: "The Salt Road".into(),
            width: Some(2400.0),
            height: Some(1600.0),
            parent_map_id: None,
            template: None,
        })
        .unwrap();
    let layers = (0..9)
        .map(|index| {
            project
                .create_map_layer(&map.id, &format!("Layer {index}"))
                .unwrap()
        })
        .collect::<Vec<_>>();

    for index in 0..200 {
        let layer_id = layers
            .get(index % layers.len())
            .map(|layer| layer.id.clone());
        project
            .create_map_marker(&NewMapMarkerInput {
                map_id: map.id.clone(),
                layer_id,
                entity_id: None,
                label: Some(format!("Marker {index}")),
                x: 20.0 + (index % 20) as f64 * 100.0,
                y: 20.0 + (index / 20) as f64 * 120.0,
                visibility: None,
                reveal: None,
            })
            .unwrap();
    }
    for index in 0..40 {
        let layer_id = layers
            .get(index % layers.len())
            .map(|layer| layer.id.clone());
        let points = (0..20)
            .map(|point| {
                [
                    50.0 + index as f64 * 10.0 + point as f64 * 5.0,
                    50.0 + index as f64 * 5.0 + point as f64 * 3.0,
                ]
            })
            .collect::<Vec<_>>();
        project
            .create_map_feature(&NewMapFeatureInput {
                map_id: map.id.clone(),
                layer_id,
                kind: "terrain".into(),
                label: Some(format!("Terrain {index}")),
                points,
                color: None,
                visibility: None,
                reveal: None,
                texture: None,
                pressure: None,
            })
            .unwrap();
    }

    let started = Instant::now();
    let loaded = project.map(&map.id).unwrap();
    let load_elapsed = started.elapsed();
    assert_eq!(loaded.layers.len(), 10);
    assert_eq!(loaded.markers.len(), 200);
    assert_eq!(loaded.features.len(), 40);
    assert!(
        load_elapsed.as_millis() < 2000,
        "map load took {load_elapsed:?}"
    );

    let started = Instant::now();
    let snapshot = project
        .create_map_snapshot(&map.id, "Scale baseline")
        .unwrap();
    let restored = project.restore_map_snapshot(&snapshot.id).unwrap();
    let restore_elapsed = started.elapsed();
    assert_eq!(snapshot.marker_count, 200);
    assert_eq!(restored.markers.len(), 200);
    assert_eq!(restored.features.len(), 40);
    assert!(
        restore_elapsed.as_millis() < 3000,
        "snapshot cycle took {restore_elapsed:?}"
    );

    let profile = project.reader_profiles().unwrap()[0].clone();
    let printed = project.reader_map(&profile.id, &map.id).unwrap();
    assert!(printed.markers.len() <= 200);
}
