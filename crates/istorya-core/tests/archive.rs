use istorya_core::map::{NewMapInput, NewMapMarkerInput};
use istorya_core::project::Project;
use istorya_core::wiki::{NewEntityInput, NewRelationshipInput};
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
fn deleted_entities_relationships_and_markers_archive_and_restore() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let character_type = type_id(&project, "Character");
    let location_type = type_id(&project, "Location");

    let mara = project
        .create_entity(&NewEntityInput {
            type_id: character_type.clone(),
            name: "Mara".into(),
            summary: Some("A guide.".into()),
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap();
    let ford = project
        .create_entity(&NewEntityInput {
            type_id: location_type,
            name: "North Ford".into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap();
    project
        .create_relationship(&NewRelationshipInput {
            from_entity_id: mara.id.clone(),
            to_entity_id: ford.id.clone(),
            kind: "guides".into(),
            label: None,
            direction: None,
            description: None,
            start_date: None,
            end_date: None,
            visibility: None,
            canon_branch_id: None,
            reveal: None,
        })
        .unwrap();

    project.delete_entity(&mara.id).unwrap();
    let archived = project.archive_entries().unwrap();
    assert!(
        archived
            .iter()
            .any(|entry| entry.kind == "entity" && entry.title == "Mara")
    );
    let entity_entry = archived
        .iter()
        .find(|entry| entry.kind == "entity")
        .unwrap()
        .id
        .clone();
    let restored_id = project.restore_archive_entry(&entity_entry).unwrap();
    assert!(
        project
            .entities(None)
            .unwrap()
            .iter()
            .any(|entity| entity.id == restored_id && entity.name == "Mara")
    );
    assert!(
        project
            .relationships(None)
            .unwrap()
            .iter()
            .any(|relationship| relationship.from_entity_id == restored_id)
    );

    let relationship = project
        .create_relationship(&NewRelationshipInput {
            from_entity_id: restored_id.clone(),
            to_entity_id: ford.id.clone(),
            kind: "knows".into(),
            label: None,
            direction: None,
            description: None,
            start_date: None,
            end_date: None,
            visibility: None,
            canon_branch_id: None,
            reveal: None,
        })
        .unwrap();
    project.delete_relationship(&relationship.id).unwrap();
    let relationship_entry = project
        .archive_entries()
        .unwrap()
        .into_iter()
        .find(|entry| entry.kind == "relationship")
        .unwrap();
    project
        .restore_archive_entry(&relationship_entry.id)
        .unwrap();
    assert_eq!(project.relationships(None).unwrap().len(), 2);

    let map = project
        .create_map(&NewMapInput {
            title: "The Salt Road".into(),
            width: None,
            height: None,
            parent_map_id: None,
            template: None,
        })
        .unwrap();
    let marker = project
        .create_map_marker(&NewMapMarkerInput {
            map_id: map.id.clone(),
            layer_id: None,
            entity_id: Some(ford.id.clone()),
            label: None,
            x: 100.0,
            y: 100.0,
            visibility: None,
            reveal: None,
        })
        .unwrap();
    project.delete_map_marker(&marker.id).unwrap();
    let marker_entry = project
        .archive_entries()
        .unwrap()
        .into_iter()
        .find(|entry| entry.kind == "marker")
        .unwrap();
    project.restore_archive_entry(&marker_entry.id).unwrap();
    assert_eq!(project.map(&map.id).unwrap().markers.len(), 1);

    project.delete_archive_entry(&marker_entry.id).unwrap();
    assert!(
        !project
            .archive_entries()
            .unwrap()
            .iter()
            .any(|entry| entry.id == marker_entry.id)
    );

    project
        .db()
        .connection()
        .execute(
            "INSERT INTO archive_entries(id, kind, title, data_json, deleted_at, expires_at)
             VALUES ('expired', 'entity', 'Old', '{}', '2000-01-01T00:00:00Z', '2000-01-02T00:00:00Z')",
            [],
        )
        .unwrap();
    project.set_archive_retention(1).unwrap();
    assert!(
        !project
            .archive_entries()
            .unwrap()
            .iter()
            .any(|entry| entry.id == "expired")
    );
}
