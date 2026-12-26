use istorya_core::project::Project;
use istorya_core::wiki::{
    FieldValueInput, NewEntityInput, NewRelationshipInput, UpdateEntityInput,
};
use serde_json::json;
use tempfile::tempdir;

fn create_project(dir: &std::path::Path) -> Project {
    Project::create(&dir.join("Salt Road"), "The Salt Road", "A. Writer").unwrap()
}

fn character_type_id(project: &Project) -> String {
    project
        .entity_types()
        .unwrap()
        .into_iter()
        .find(|entity_type| entity_type.name == "Character")
        .expect("character type is seeded")
        .id
}

#[test]
fn reader_profiles_track_independent_progression() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let profiles = project.reader_profiles().unwrap();
    assert_eq!(profiles.len(), 1);
    let branch = project.canon_branches().unwrap()[0].clone();
    let second = project
        .create_reader_profile("Beta reader", &branch.id)
        .unwrap();

    let book_id = project.snapshot().books[0].id.clone();
    let first = project.snapshot().books[0].chapters[0].id.clone();
    let second_chapter = project
        .create_chapter(&book_id, "Chapter Two", None)
        .unwrap();

    project.reveal_for_reader(&second.id, &first).unwrap();
    let beta = project.reader_view(&second.id).unwrap();
    assert_eq!(beta.books.len(), 1);
    assert_eq!(beta.books[0].chapters.len(), 1);
    assert_eq!(beta.books[0].chapters[0].id, first);

    let default = project.reader_view(&profiles[0].id).unwrap();
    assert!(default.books.is_empty());

    project
        .reveal_for_reader(&second.id, &second_chapter.id)
        .unwrap();
    let beta = project.reader_view(&second.id).unwrap();
    assert_eq!(beta.books[0].chapters.len(), 2);
    project.reset_reader_progress(&second.id).unwrap();
    assert!(project.reader_view(&second.id).unwrap().books.is_empty());

    project.delete_reader_profile(&second.id).unwrap();
    assert_eq!(project.reader_profiles().unwrap().len(), 1);
    assert!(project.delete_reader_profile(&profiles[0].id).is_err());
}

#[test]
fn reader_view_hides_author_only_entities_fields_and_links() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let profile = project.reader_profiles().unwrap()[0].clone();
    let type_id = character_type_id(&project);
    let public = project
        .create_entity(&NewEntityInput {
            type_id: type_id.clone(),
            name: "Mara".into(),
            summary: Some("A guide.".into()),
            aliases: None,
            visibility: None,
            fields: Some(vec![FieldValueInput {
                field_key: "personality".into(),
                value: Some(json!("Watchful.")),
                visibility: Some("public".into()),
            }]),
        })
        .unwrap();
    let secret = project
        .create_entity(&NewEntityInput {
            type_id,
            name: "The Hidden Heir".into(),
            summary: None,
            aliases: None,
            visibility: Some("author_only".into()),
            fields: None,
        })
        .unwrap();
    let second = project
        .create_entity(&NewEntityInput {
            type_id: project
                .entity_types()
                .unwrap()
                .into_iter()
                .find(|entity_type| entity_type.name == "Location")
                .unwrap()
                .id,
            name: "North Ford".into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap();
    let relationship = project
        .create_relationship(&NewRelationshipInput {
            from_entity_id: public.id.clone(),
            to_entity_id: second.id.clone(),
            kind: "knows".into(),
            label: Some("Secret route".into()),
            direction: None,
            description: None,
            start_date: None,
            end_date: None,
            visibility: Some("author_only".into()),
            canon_branch_id: None,
            reveal: None,
        })
        .unwrap();

    let initial = project.reader_view(&profile.id).unwrap();
    assert_eq!(initial.entities.len(), 2);
    assert!(
        initial
            .entities
            .iter()
            .all(|entity| entity.relationships.is_empty())
    );
    project
        .set_manual_reveal(&profile.id, "relationship", &relationship.id, true)
        .unwrap();
    let revealed = project.reader_view(&profile.id).unwrap();
    assert!(
        revealed
            .entities
            .iter()
            .any(|entity| !entity.relationships.is_empty())
    );

    project
        .reveal_for_reader(&profile.id, &project.snapshot().books[0].chapters[0].id)
        .unwrap();
    project
        .save_document(
            &project.snapshot().books[0].chapters[0].id,
            &format!(
                "[Mara](istorya://entity/{}) meets [The Hidden Heir](istorya://entity/{}).",
                public.id, secret.id
            ),
            false,
        )
        .unwrap();
    let view = project.reader_view(&profile.id).unwrap();
    let entity = view
        .entities
        .iter()
        .find(|entity| entity.id == public.id)
        .unwrap();
    assert_eq!(entity.name, "Mara");
    assert!(view.entities.iter().all(|entity| entity.id != secret.id));
    assert!(
        entity
            .fields
            .iter()
            .any(|field| field.field_key == "personality")
    );
    let content = &view.books[0].chapters[0].content;
    assert!(content.contains("[Mara](istorya://entity/"));
    assert!(!content.contains(&secret.id));
    assert!(content.contains("The Hidden Heir"));
}

#[test]
fn reveal_conditions_manual_overrides_and_audit_are_enforced() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let profile = project.reader_profiles().unwrap()[0].clone();
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    let type_id = character_type_id(&project);
    let entity = project
        .create_entity(&NewEntityInput {
            type_id,
            name: "Late Arrival".into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap();
    project
        .update_entity(
            &entity.id,
            &UpdateEntityInput {
                visibility: Some("progression_locked".into()),
                reveal: Some(json!({ "chapter": chapter })),
                ..UpdateEntityInput::default()
            },
        )
        .unwrap();

    assert!(
        project
            .reader_view(&profile.id)
            .unwrap()
            .entities
            .is_empty()
    );
    project.reveal_for_reader(&profile.id, &chapter).unwrap();
    assert_eq!(project.reader_view(&profile.id).unwrap().entities.len(), 1);

    project
        .set_manual_reveal(&profile.id, "entity", &entity.id, false)
        .unwrap();
    assert!(
        project
            .reader_view(&profile.id)
            .unwrap()
            .entities
            .is_empty()
    );
    project
        .set_manual_reveal(&profile.id, "entity", &entity.id, true)
        .unwrap();
    assert_eq!(project.reader_view(&profile.id).unwrap().entities.len(), 1);
    let entries = project.spoiler_audit(&profile.id, 10).unwrap();
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].action, "reveal");
    project
        .clear_manual_reveal(&profile.id, "entity", &entity.id)
        .unwrap();
    assert_eq!(project.spoiler_audit(&profile.id, 10).unwrap().len(), 3);
    assert_eq!(project.reader_view(&profile.id).unwrap().entities.len(), 1);
}

#[test]
fn reader_search_only_returns_revealed_documents_and_visible_entities() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let profile = project.reader_profiles().unwrap()[0].clone();
    let book = project.snapshot().books[0].id.clone();
    let first = project.snapshot().books[0].chapters[0].id.clone();
    let second = project.create_chapter(&book, "Chapter Two", None).unwrap();
    project
        .save_document(&first, "Mara waits at the ford.", false)
        .unwrap();
    project
        .save_document(&second.id, "The secret heir crosses the river.", false)
        .unwrap();
    project.reveal_for_reader(&profile.id, &first).unwrap();

    let hidden = project.reader_search(&profile.id, "secret", 20).unwrap();
    assert_eq!(hidden.total, 0);

    let visible = project.reader_search(&profile.id, "Mara", 20).unwrap();
    assert!(visible.total >= 1);
}

#[test]
fn bookmarks_and_annotations_require_revealed_documents() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let profile = project.reader_profiles().unwrap()[0].clone();
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    assert!(
        project
            .add_reader_bookmark(&profile.id, &chapter, Some("Chapter One"))
            .is_err()
    );
    project.reveal_for_reader(&profile.id, &chapter).unwrap();
    let bookmark = project
        .add_reader_bookmark(&profile.id, &chapter, Some("Chapter One"))
        .unwrap();
    assert_eq!(project.reader_bookmarks(&profile.id).unwrap().len(), 1);
    project.delete_reader_bookmark(&bookmark.id).unwrap();
    assert!(project.reader_bookmarks(&profile.id).unwrap().is_empty());

    let annotation = project
        .add_reader_annotation(&profile.id, &chapter, Some("the ford"), "Check this scene.")
        .unwrap();
    assert_eq!(annotation.note, "Check this scene.");
    assert_eq!(project.reader_annotations(&profile.id).unwrap().len(), 1);
    project.delete_reader_annotation(&annotation.id).unwrap();
    assert!(project.reader_annotations(&profile.id).unwrap().is_empty());
}

#[test]
fn reader_export_contains_only_revealed_and_public_content() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let profile = project.reader_profiles().unwrap()[0].clone();
    let type_id = character_type_id(&project);
    let public = project
        .create_entity(&NewEntityInput {
            type_id: type_id.clone(),
            name: "Mara".into(),
            summary: Some("A guide.".into()),
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap();
    project
        .create_entity(&NewEntityInput {
            type_id,
            name: "Hidden Heir".into(),
            summary: None,
            aliases: None,
            visibility: Some("author_only".into()),
            fields: None,
        })
        .unwrap();
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter, "The tide crossed the road.", false)
        .unwrap();
    project.reveal_for_reader(&profile.id, &chapter).unwrap();
    let export = project.reader_export_markdown(&profile.id).unwrap();
    assert!(export.contains("The tide crossed the road."));
    assert!(export.contains(public.name.as_str()));
    assert!(!export.contains("Hidden Heir"));
}
