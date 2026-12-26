use istorya_core::project::Project;
use istorya_core::wiki::{NewEntityInput, NewRelationshipInput, UpdateRelationshipInput};
use tempfile::tempdir;

fn create_project(dir: &std::path::Path) -> Project {
    Project::create(&dir.join("Salt Road"), "The Salt Road", "A. Writer").unwrap()
}

fn type_id(project: &Project, name: &str) -> String {
    project
        .entities(None)
        .unwrap()
        .into_iter()
        .find(|entity| entity.type_name == name)
        .map(|entity| entity.type_id)
        .unwrap_or_else(|| {
            project
                .entity_types()
                .unwrap()
                .into_iter()
                .find(|entity_type| entity_type.name == name)
                .unwrap()
                .id
        })
}

#[test]
fn relationship_graph_filters_hidden_nodes_and_edges_for_readers() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let profile = project.reader_profiles().unwrap()[0].clone();
    let character_type = type_id(&project, "Character");
    let location_type = type_id(&project, "Location");

    let mara = project
        .create_entity(&NewEntityInput {
            type_id: character_type.clone(),
            name: "Mara".into(),
            summary: None,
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
    let hidden = project
        .create_entity(&NewEntityInput {
            type_id: character_type,
            name: "Hidden Heir".into(),
            summary: None,
            aliases: None,
            visibility: Some("author_only".into()),
            fields: None,
        })
        .unwrap();
    project
        .create_relationship(&NewRelationshipInput {
            from_entity_id: mara.id.clone(),
            to_entity_id: ford.id.clone(),
            kind: "travels".into(),
            label: None,
            direction: None,
            description: None,
            start_date: Some("1200-01-01".into()),
            end_date: None,
            visibility: None,
            canon_branch_id: None,
            reveal: None,
        })
        .unwrap();
    project
        .create_relationship(&NewRelationshipInput {
            from_entity_id: mara.id.clone(),
            to_entity_id: hidden.id.clone(),
            kind: "knows".into(),
            label: None,
            direction: None,
            description: None,
            start_date: None,
            end_date: None,
            visibility: Some("author_only".into()),
            canon_branch_id: None,
            reveal: None,
        })
        .unwrap();

    let author_graph = project.relationship_graph(None).unwrap();
    assert_eq!(author_graph.nodes.len(), 3);
    assert_eq!(author_graph.edges.len(), 2);
    assert!(
        author_graph
            .edges
            .iter()
            .any(|edge| edge.start_date.as_deref() == Some("1200-01-01"))
    );

    let updated = project
        .update_relationship(
            &author_graph.edges[0].id,
            &UpdateRelationshipInput {
                label: Some("Long road".into()),
                ..UpdateRelationshipInput::default()
            },
        )
        .unwrap();
    assert_eq!(updated.label, "Long road");
    assert_eq!(updated.start_date.as_deref(), Some("1200-01-01"));
    let refreshed = project.relationship_graph(None).unwrap();
    assert!(refreshed.edges.iter().any(|edge| edge.label == "Long road"));

    let reader_graph = project.relationship_graph(Some(&profile.id)).unwrap();
    assert_eq!(reader_graph.nodes.len(), 2);
    assert!(reader_graph.nodes.iter().all(|node| node.id != hidden.id));
    assert_eq!(reader_graph.edges.len(), 1);
    assert_eq!(reader_graph.edges[0].kind, "travels");
}
