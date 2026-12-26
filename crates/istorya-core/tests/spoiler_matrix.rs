use istorya_core::ai::{AiConsent, AiGate};
use istorya_core::ai_manager::{NewAiFindingInput, create_finding};
use istorya_core::project::Project;
use istorya_core::wiki::{FieldValueInput, NewEntityInput, NewRelationshipInput};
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
fn spoiler_matrix_covers_view_search_export_context_audit_and_overrides() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let profile = project.reader_profiles().unwrap()[0].clone();
    let character_type = type_id(&project, "Character");
    let location_type = type_id(&project, "Location");

    let mara = project
        .create_entity(&NewEntityInput {
            type_id: character_type.clone(),
            name: "Mara".into(),
            summary: Some("A guide.".into()),
            aliases: None,
            visibility: None,
            fields: Some(vec![
                FieldValueInput {
                    field_key: "personality".into(),
                    value: Some(json!("Watchful.")),
                    visibility: Some("public".into()),
                },
                FieldValueInput {
                    field_key: "secrets".into(),
                    value: Some(json!("She knows the heir.")),
                    visibility: Some("author_only".into()),
                },
            ]),
        })
        .unwrap();
    let hidden = project
        .create_entity(&NewEntityInput {
            type_id: character_type,
            name: "Hidden Heir".into(),
            summary: Some("Must not be exposed.".into()),
            aliases: None,
            visibility: Some("author_only".into()),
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
            kind: "crosses".into(),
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

    let book = project.snapshot().books[0].id.clone();
    let first = project.snapshot().books[0].chapters[0].id.clone();
    let second = project.create_chapter(&book, "Chapter Two", None).unwrap();
    project
        .save_document(
            &first,
            &format!(
                "[Mara](istorya://entity/{}) walks north. [Hidden Heir](istorya://entity/{}) waits.",
                mara.id, hidden.id
            ),
            false,
        )
        .unwrap();
    project
        .save_document(&second.id, "The secret crossing happens here.", false)
        .unwrap();
    project.reveal_for_reader(&profile.id, &first).unwrap();

    let view = project.reader_view(&profile.id).unwrap();
    assert!(view.entities.iter().all(|entity| entity.id != hidden.id));
    assert!(
        view.entities
            .iter()
            .all(|entity| entity.name != "Hidden Heir")
    );
    let mara_view = view
        .entities
        .iter()
        .find(|entity| entity.id == mara.id)
        .unwrap();
    assert!(
        mara_view
            .fields
            .iter()
            .all(|field| field.field_key != "secrets")
    );
    assert!(mara_view.relationships.is_empty());
    assert!(!view.books[0].chapters[0].content.contains(&hidden.id));
    assert!(view.books[0].chapters[0].content.contains("Hidden Heir"));

    let secret_search = project.reader_search(&profile.id, "secret", 20).unwrap();
    assert_eq!(secret_search.total, 0);
    let hidden_search = project
        .reader_search(&profile.id, "Hidden Heir", 20)
        .unwrap();
    assert!(
        hidden_search
            .entities
            .iter()
            .all(|entity| entity.id != hidden.id)
    );

    let export = project.reader_export_markdown(&profile.id).unwrap();
    assert!(!export.contains(&hidden.id));
    assert!(!export.contains("secret crossing"));
    assert!(!export.contains("Must not be exposed"));
    assert!(export.contains("A guide."));
    assert!(export.contains("Mara"));

    let gate = AiGate::new(AiConsent::Enabled);
    let context = project.ai_context(&gate, &profile.id, "", 20).unwrap();
    assert!(!context.context.contains(&hidden.id));
    assert!(!context.context.contains("secret crossing"));
    assert!(!context.context.contains("Must not be exposed"));
    assert!(context.context.contains("A guide."));

    let gate = AiGate::new(AiConsent::Enabled);
    create_finding(
        project.db().connection(),
        &gate,
        &NewAiFindingInput {
            assistant: "writing".into(),
            severity: "info".into(),
            confidence: 0.5,
            title: "Author-only AI note".into(),
            detail: "Generated output for the author.".into(),
            source: "model:test".into(),
        },
    )
    .unwrap();
    let report = project.spoiler_report(&profile.id, 200).unwrap();
    assert!(
        report
            .iter()
            .any(|entry| entry.subject_id == hidden.id && !entry.visible)
    );
    assert!(report.iter().any(|entry| {
        entry.subject_type == "ai_output"
            && entry.label == "Author-only AI note"
            && !entry.visible
            && entry.visibility == "author_only"
    }));
    assert!(report.iter().any(|entry| {
        entry.subject_type == "reader_export"
            && entry.visible
            && entry.visibility == "reader_filtered"
    }));
    assert!(report.iter().any(|entry| {
        entry.subject_type == "summary"
            && entry.subject_id == hidden.id
            && !entry.visible
            && entry.label == "Summary: Hidden Heir"
    }));
    assert!(report.iter().any(|entry| {
        entry.subject_type == "summary"
            && entry.subject_id == mara.id
            && entry.visible
            && entry.label == "Summary: Mara"
    }));
    assert!(report.iter().any(|entry| {
        entry.subject_type == "field" && entry.label == "Secrets" && !entry.visible
    }));
    assert!(
        report
            .iter()
            .any(|entry| entry.subject_type == "relationship" && !entry.visible)
    );

    project
        .set_manual_reveal(&profile.id, "entity", &hidden.id, true)
        .unwrap();
    let overridden = project.reader_view(&profile.id).unwrap();
    assert!(
        overridden
            .entities
            .iter()
            .any(|entity| entity.id == hidden.id)
    );
}
