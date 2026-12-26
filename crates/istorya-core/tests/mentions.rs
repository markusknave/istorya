use istorya_core::error::codes;
use istorya_core::project::Project;
use istorya_core::wiki::{NewEntityInput, UpdateEntityInput};
use std::path::Path;
use tempfile::tempdir;

fn create_project(dir: &Path) -> Project {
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

fn create_character(project: &Project, name: &str, aliases: &[&str]) -> String {
    project
        .create_entity(&NewEntityInput {
            type_id: character_type_id(project),
            name: name.into(),
            summary: None,
            aliases: Some(aliases.iter().map(|alias| alias.to_string()).collect()),
            visibility: None,
            fields: None,
        })
        .unwrap()
        .id
}

#[test]
fn detects_names_and_aliases_with_word_boundaries() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let mara = create_character(&project, "Mara Venn", &["Mara"]);
    let tomas = create_character(&project, "Tomas Reed", &[]);
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(
            &chapter,
            "Mara Venn met Tomas Reed at the mill. Maras is not Mara.",
            false,
        )
        .unwrap();

    let mara_mentions = project.mentions(&mara).unwrap();
    assert_eq!(mara_mentions.len(), 2);
    assert!(
        mara_mentions
            .iter()
            .all(|mention| mention.status == "accepted")
    );
    assert_eq!(mara_mentions[0].document_title, "Chapter One");
    assert!(mara_mentions[0].snippet.contains("Mara Venn"));
    assert_eq!(project.mentions(&tomas).unwrap().len(), 1);

    project
        .save_document(&chapter, "No names here.", false)
        .unwrap();
    assert!(project.mentions(&mara).unwrap().is_empty());
    assert!(project.mentions(&tomas).unwrap().is_empty());
}

#[test]
fn marks_ambiguous_surfaces_as_suggestions_and_keeps_status() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let mara = create_character(&project, "Mara Venn", &["Wren"]);
    let tomas = create_character(&project, "Tomas Reed", &["Wren"]);
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter, "Wren arrived before dawn.", false)
        .unwrap();

    let mara_mentions = project.mentions(&mara).unwrap();
    let tomas_mentions = project.mentions(&tomas).unwrap();
    assert_eq!(mara_mentions.len(), 1);
    assert_eq!(tomas_mentions.len(), 1);
    assert_eq!(mara_mentions[0].status, "suggested");
    assert_eq!(tomas_mentions[0].status, "suggested");
    assert_eq!(
        mara_mentions[0].start_offset,
        tomas_mentions[0].start_offset
    );

    let rejected = project
        .set_mention_status(&mara_mentions[0].id, "rejected")
        .unwrap();
    assert_eq!(rejected.status, "rejected");
    let accepted = project
        .set_mention_status(&tomas_mentions[0].id, "accepted")
        .unwrap();
    assert_eq!(accepted.status, "accepted");

    let root = project.root().to_path_buf();
    drop(project);
    let reopened = Project::open(&root).unwrap();
    assert_eq!(reopened.mentions(&mara).unwrap()[0].status, "rejected");
    assert_eq!(reopened.mentions(&tomas).unwrap()[0].status, "accepted");

    let bad = reopened
        .set_mention_status(&tomas_mentions[0].id, "ignored")
        .unwrap_err();
    assert_eq!(bad.code, codes::INVALID_INPUT);
}

#[test]
fn entity_rename_refreshes_mentions_without_losing_the_entity() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let mara = create_character(&project, "Mara Venn", &[]);
    let chapter = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter, "Mara Venn crossed the salt road.", false)
        .unwrap();
    assert_eq!(project.mentions(&mara).unwrap()[0].surface, "Mara Venn");

    project
        .update_entity(
            &mara,
            &UpdateEntityInput {
                name: Some("Mara Ash".into()),
                ..UpdateEntityInput::default()
            },
        )
        .unwrap();
    assert!(project.mentions(&mara).unwrap().is_empty());

    project
        .save_document(&chapter, "Mara Ash crossed the salt road.", false)
        .unwrap();
    let mentions = project.mentions(&mara).unwrap();
    assert_eq!(mentions.len(), 1);
    assert_eq!(mentions[0].entity_id, mara);
    assert_eq!(mentions[0].surface, "Mara Ash");
}
