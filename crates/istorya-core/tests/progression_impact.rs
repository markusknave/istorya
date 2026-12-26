use istorya_core::project::Project;
use istorya_core::wiki::{NewEntityInput, UpdateEntityInput};
use serde_json::json;
use tempfile::tempdir;

#[test]
fn progression_impact_report_lists_subjects_affected_by_chapter_move() {
    let dir = tempdir().unwrap();
    let project =
        Project::create(&dir.path().join("Salt Road"), "The Salt Road", "A. Writer").unwrap();
    let snapshot = project.snapshot();
    let book = snapshot.books[0].id.clone();
    let first = snapshot.books[0].chapters[0].id.clone();
    let second = project.create_chapter(&book, "Chapter Two", None).unwrap();
    let profile = project.reader_profiles().unwrap()[0].clone();
    let entity_type = project
        .entity_types()
        .unwrap()
        .into_iter()
        .find(|entity_type| entity_type.name == "Character")
        .unwrap()
        .id;
    let entity = project
        .create_entity(&NewEntityInput {
            type_id: entity_type,
            name: "Late Arrival".into(),
            summary: None,
            aliases: None,
            visibility: Some("progression_locked".into()),
            fields: None,
        })
        .unwrap();
    project
        .update_entity(
            &entity.id,
            &UpdateEntityInput {
                reveal: Some(json!({ "chapter": second.id })),
                ..Default::default()
            },
        )
        .unwrap();

    let report = project
        .progression_impact_preview(&[second.id.clone(), first.clone()])
        .unwrap();
    let impact = report
        .iter()
        .find(|entry| entry.subject_id == entity.id)
        .expect("entity impact");
    assert_eq!(impact.profile_id, profile.id);
    assert_eq!(impact.subject_type, "entity");
    assert_eq!(impact.chapter_id, second.id);
    assert_eq!(impact.chapter_title, "Chapter Two");
    assert_eq!(impact.change, "earlier");
    assert_eq!(impact.previous_position, 2);
    assert_eq!(impact.proposed_position, 1);

    project.reveal_for_reader(&profile.id, &second.id).unwrap();
    let after_reveal = project
        .progression_impact_preview(&[second.id, first])
        .unwrap();
    assert!(
        after_reveal
            .iter()
            .all(|entry| entry.subject_id != entity.id)
    );
}
