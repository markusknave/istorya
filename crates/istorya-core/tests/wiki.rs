use istorya_core::error::codes;
use istorya_core::project::Project;
use istorya_core::wiki::{
    DeleteEntityOptions, FieldValueInput, NewEntityInput, NewEntityReferenceInput,
    NewEntityTypeInput, NewFieldInput, NewRelationshipInput, UpdateEntityInput,
    UpdateEntityTypeInput,
};
use rusqlite::Connection;
use serde_json::json;
use std::collections::HashSet;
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

fn field(key: &str, label: &str, field_type: &str) -> NewFieldInput {
    NewFieldInput {
        field_key: key.into(),
        label: label.into(),
        field_type: field_type.into(),
        ..NewFieldInput::default()
    }
}

fn create_character(project: &Project, name: &str) -> String {
    project
        .create_entity(&NewEntityInput {
            type_id: character_type_id(project),
            name: name.into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap()
        .id
}

#[test]
fn seeds_builtin_types_and_character_profile_fields() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let types = project.entity_types().unwrap();
    assert_eq!(types.len(), 14);
    assert!(types.iter().all(|entity_type| entity_type.is_builtin));

    let character = types
        .iter()
        .find(|entity_type| entity_type.name == "Character")
        .unwrap();
    let keys: HashSet<_> = character
        .fields
        .iter()
        .map(|field| field.field_key.as_str())
        .collect();
    for expected in [
        "full_name",
        "appearance",
        "personality",
        "background",
        "abilities",
        "goals",
        "secrets",
        "notes",
    ] {
        assert!(keys.contains(expected), "missing field {expected}");
    }
    let secrets = character
        .fields
        .iter()
        .find(|field| field.field_key == "secrets")
        .unwrap();
    assert_eq!(secrets.visibility, "author_only");
    assert_eq!(
        character
            .fields
            .first()
            .map(|field| field.field_key.as_str()),
        Some("full_name")
    );

    let reopened = Project::open(project.root()).unwrap();
    assert_eq!(reopened.entity_types().unwrap().len(), 14);
}

#[test]
fn creates_reads_and_updates_an_entity() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let entity = project
        .create_entity(&NewEntityInput {
            type_id: character_type_id(&project),
            name: "Mara Venn".into(),
            summary: Some("A cartographer on the salt road.".into()),
            aliases: Some(vec!["Mara".into(), "The Cartwright".into(), "Mara".into()]),
            visibility: Some("public".into()),
            fields: Some(vec![
                FieldValueInput {
                    field_key: "full_name".into(),
                    value: Some(json!("Mara Venn of Ash")),
                    visibility: None,
                },
                FieldValueInput {
                    field_key: "personality".into(),
                    value: Some(json!("Watchful, dry, and slow to trust.")),
                    visibility: None,
                },
            ]),
        })
        .unwrap();
    assert_eq!(entity.aliases, vec!["Mara", "The Cartwright"]);
    assert_eq!(
        entity
            .fields
            .iter()
            .find(|field| field.field_key == "personality")
            .unwrap()
            .value,
        Some(json!("Watchful, dry, and slow to trust."))
    );

    let updated = project
        .update_entity(
            &entity.id,
            &UpdateEntityInput {
                name: Some("Mara Venn-Ash".into()),
                summary: Some("Cartographer and reluctant guide.".into()),
                aliases: Some(vec!["Mara".into(), "Ash".into()]),
                visibility: None,
                canon_branch_id: None,
                reveal: None,
                fields: Some(vec![FieldValueInput {
                    field_key: "appearance".into(),
                    value: Some(json!("Salt-stained coat and a broken compass.")),
                    visibility: Some("author_only".into()),
                }]),
            },
        )
        .unwrap();
    assert_eq!(updated.id, entity.id);
    assert_eq!(updated.name, "Mara Venn-Ash");
    assert_eq!(updated.aliases, vec!["Ash", "Mara"]);
    let appearance = updated
        .fields
        .iter()
        .find(|field| field.field_key == "appearance")
        .unwrap();
    assert_eq!(
        appearance.value,
        Some(json!("Salt-stained coat and a broken compass."))
    );
    assert_eq!(appearance.visibility, "author_only");

    let reopened = Project::open(project.root()).unwrap();
    let reloaded = reopened.entity(&entity.id).unwrap();
    assert_eq!(reloaded.name, "Mara Venn-Ash");
    assert_eq!(
        reloaded
            .fields
            .iter()
            .find(|field| field.field_key == "full_name")
            .unwrap()
            .value,
        Some(json!("Mara Venn of Ash"))
    );
}

#[test]
fn custom_types_inherit_template_fields() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let parent = project
        .create_entity_type(&NewEntityTypeInput {
            name: "Ship".into(),
            description: Some("A vessel in the fleet.".into()),
            parent_template_id: None,
            fields: Some(vec![field("origin", "Origin", "text")]),
        })
        .unwrap();
    let child = project
        .create_entity_type(&NewEntityTypeInput {
            name: "Longship".into(),
            description: None,
            parent_template_id: parent.template_id.clone(),
            fields: Some(vec![field("oars", "Oar count", "number")]),
        })
        .unwrap();
    let keys: HashSet<_> = child
        .fields
        .iter()
        .map(|field| field.field_key.as_str())
        .collect();
    assert!(keys.contains("origin"), "inherited field is missing");
    assert!(keys.contains("oars"));

    let entity = project
        .create_entity(&NewEntityInput {
            type_id: child.id.clone(),
            name: "Salt Wind".into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: Some(vec![FieldValueInput {
                field_key: "origin".into(),
                value: Some(json!("Ash harbor")),
                visibility: None,
            }]),
        })
        .unwrap();
    assert_eq!(entity.type_name, "Longship");
    assert_eq!(
        entity
            .fields
            .iter()
            .find(|field| field.field_key == "origin")
            .unwrap()
            .value,
        Some(json!("Ash harbor"))
    );

    let duplicate = project
        .create_entity_type(&NewEntityTypeInput {
            name: "Longship".into(),
            description: None,
            parent_template_id: None,
            fields: None,
        })
        .unwrap_err();
    assert_eq!(duplicate.code, codes::INVALID_INPUT);
}

#[test]
fn relationships_are_created_and_listed_from_both_ends() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let mara = create_character(&project, "Mara Venn");
    let tomas = create_character(&project, "Tomas Reed");
    let relationship = project
        .create_relationship(&NewRelationshipInput {
            from_entity_id: mara.clone(),
            to_entity_id: tomas.clone(),
            kind: "sibling".into(),
            label: Some("Sister".into()),
            direction: Some("bidirectional".into()),
            description: Some("Raised in the same mill house.".into()),
            start_date: Some("Before the crossing".into()),
            end_date: None,
            visibility: Some("public".into()),
            canon_branch_id: None,
            reveal: None,
        })
        .unwrap();
    assert_eq!(relationship.from_entity_id, mara);
    assert_eq!(relationship.to_entity_id, tomas);
    assert_eq!(relationship.from_name, "Mara Venn");
    assert_eq!(relationship.to_name, "Tomas Reed");
    assert_eq!(relationship.direction, "bidirectional");
    assert_eq!(relationship.label, "Sister");
    assert_eq!(
        relationship.start_date.as_deref(),
        Some("Before the crossing")
    );
    assert_eq!(relationship.end_date, None);

    let from_mara = project.relationships(Some(&mara)).unwrap();
    assert_eq!(from_mara.len(), 1);
    let from_tomas = project.relationships(Some(&tomas)).unwrap();
    assert_eq!(from_tomas.len(), 1);
    assert_eq!(project.relationships(None).unwrap().len(), 1);
}

#[test]
fn validates_entities_types_relationships_and_fields() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let character = character_type_id(&project);

    let empty = project
        .create_entity(&NewEntityInput {
            type_id: character.clone(),
            name: "   ".into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap_err();
    assert_eq!(empty.code, codes::INVALID_INPUT);

    let missing_type = project
        .create_entity(&NewEntityInput {
            type_id: "11111111-1111-4111-8111-111111111111".into(),
            name: "Nobody".into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap_err();
    assert_eq!(missing_type.code, codes::NOT_FOUND);

    let entity = create_character(&project, "Mara");
    let bad_visibility = project
        .update_entity(
            &entity,
            &UpdateEntityInput {
                visibility: Some("visible_to_everyone".into()),
                ..UpdateEntityInput::default()
            },
        )
        .unwrap_err();
    assert_eq!(bad_visibility.code, codes::INVALID_INPUT);

    let self_relationship = project
        .create_relationship(&NewRelationshipInput {
            from_entity_id: entity.clone(),
            to_entity_id: entity.clone(),
            kind: "self".into(),
            label: None,
            direction: None,
            description: None,
            start_date: None,
            end_date: None,
            visibility: None,
            canon_branch_id: None,
            reveal: None,
        })
        .unwrap_err();
    assert_eq!(self_relationship.code, codes::INVALID_INPUT);

    let bad_field_type = project
        .create_entity_type(&NewEntityTypeInput {
            name: "Broken fields".into(),
            description: None,
            parent_template_id: None,
            fields: Some(vec![field("thing", "Thing", "quantum")]),
        })
        .unwrap_err();
    assert_eq!(bad_field_type.code, codes::INVALID_INPUT);
}

#[test]
fn searches_entities_by_name_alias_fields_and_relationships() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let mara = project
        .create_entity(&NewEntityInput {
            type_id: character_type_id(&project),
            name: "Mara Venn".into(),
            summary: Some("A cartographer who maps the salt road.".into()),
            aliases: Some(vec!["Cartwright".into()]),
            visibility: None,
            fields: Some(vec![FieldValueInput {
                field_key: "personality".into(),
                value: Some(json!("Dry-humored and watchful.")),
                visibility: None,
            }]),
        })
        .unwrap();
    let tomas = create_character(&project, "Tomas Reed");
    project
        .create_relationship(&NewRelationshipInput {
            from_entity_id: mara.id.clone(),
            to_entity_id: tomas.clone(),
            kind: "sibling".into(),
            label: Some("Sister".into()),
            direction: Some("bidirectional".into()),
            description: Some("Raised in the same mill house.".into()),
            start_date: None,
            end_date: None,
            visibility: None,
            canon_branch_id: None,
            reveal: None,
        })
        .unwrap();

    for query in ["Cartwright", "cartographer", "watchful"] {
        let results = project.search_wiki(query, 20).unwrap();
        assert_eq!(results.total, 1, "query {query}");
        assert_eq!(results.hits[0].entity_id, mara.id);
        assert_eq!(results.hits[0].type_name, "Character");
    }
    assert_eq!(project.search_wiki("sibling", 20).unwrap().total, 2);
    assert_eq!(project.search_wiki("mill house", 20).unwrap().total, 2);

    let limited = project.search_wiki("sibling", 1).unwrap();
    assert_eq!(limited.total, 2);
    assert_eq!(limited.hits.len(), 1);
    assert!(project.search_wiki("zzzz", 20).unwrap().hits.is_empty());

    project
        .update_entity(
            &mara.id,
            &UpdateEntityInput {
                name: Some("Mara Venn-Ash".into()),
                fields: Some(vec![FieldValueInput {
                    field_key: "personality".into(),
                    value: Some(json!("A patient navigator.")),
                    visibility: None,
                }]),
                ..UpdateEntityInput::default()
            },
        )
        .unwrap();
    assert_eq!(project.search_wiki("watchful", 20).unwrap().total, 0);
    assert_eq!(project.search_wiki("navigator", 20).unwrap().total, 1);
    assert_eq!(project.search_wiki("Mara Venn", 20).unwrap().total, 1);
    assert_eq!(project.search_wiki("Mara Venn-Ash", 20).unwrap().total, 1);
}

#[test]
fn creates_and_deletes_entity_references() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let mara = create_character(&project, "Mara Venn");
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();

    let document = project
        .create_entity_reference(&NewEntityReferenceInput {
            entity_id: mara.clone(),
            reference_type: "document".into(),
            target: chapter_id.clone(),
            label: Some("First appearance".into()),
        })
        .unwrap();
    assert_eq!(document.reference_type, "document");
    assert_eq!(document.target, chapter_id);
    assert_eq!(document.label, "First appearance");

    let url = project
        .create_entity_reference(&NewEntityReferenceInput {
            entity_id: mara.clone(),
            reference_type: "url".into(),
            target: "https://example.invalid/map".into(),
            label: None,
        })
        .unwrap();
    let detail = project.entity(&mara).unwrap();
    assert_eq!(detail.references.len(), 2);
    assert!(
        detail
            .references
            .iter()
            .any(|reference| reference.id == document.id)
    );

    project.delete_entity_reference(&url.id).unwrap();
    assert_eq!(project.entity(&mara).unwrap().references.len(), 1);

    let missing_document = project
        .create_entity_reference(&NewEntityReferenceInput {
            entity_id: mara.clone(),
            reference_type: "document".into(),
            target: "11111111-1111-4111-8111-111111111111".into(),
            label: None,
        })
        .unwrap_err();
    assert_eq!(missing_document.code, codes::NOT_FOUND);

    let bad_type = project
        .create_entity_reference(&NewEntityReferenceInput {
            entity_id: mara.clone(),
            reference_type: "video".into(),
            target: "x".into(),
            label: None,
        })
        .unwrap_err();
    assert_eq!(bad_type.code, codes::INVALID_INPUT);

    let empty_target = project
        .create_entity_reference(&NewEntityReferenceInput {
            entity_id: mara.clone(),
            reference_type: "url".into(),
            target: "   ".into(),
            label: None,
        })
        .unwrap_err();
    assert_eq!(empty_target.code, codes::INVALID_INPUT);

    let missing = project
        .delete_entity_reference("11111111-1111-4111-8111-111111111111")
        .unwrap_err();
    assert_eq!(missing.code, codes::NOT_FOUND);
}

#[test]
fn backfills_wiki_search_when_upgrading_from_schema_three() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let mara = project
        .create_entity(&NewEntityInput {
            type_id: character_type_id(&project),
            name: "Mara Venn".into(),
            summary: Some("A salt-road cartographer.".into()),
            aliases: Some(vec!["Cartwright".into()]),
            visibility: None,
            fields: Some(vec![FieldValueInput {
                field_key: "personality".into(),
                value: Some(json!("Watchful.")),
                visibility: None,
            }]),
        })
        .unwrap();
    let root = project.root().to_path_buf();
    drop(project);
    {
        let connection = Connection::open(root.join("istorya.db")).unwrap();
        connection
            .execute_batch(
                "DROP TABLE wiki_fts;
                 DROP TABLE entity_mentions;
                 DROP TABLE spoiler_audit;
                 DROP TABLE manual_reveals;
                 DROP TABLE reader_annotations;
                 DROP TABLE reader_bookmarks;
                 DROP TABLE ai_permissions;
                 DROP TABLE ai_jobs;
                 DROP TABLE ai_context_profiles;
                 DROP TABLE ai_index_sources;
                 DROP TABLE ai_schedule;
                 DROP TABLE ai_findings;
                 DROP TABLE ai_assignments;
                 DROP TABLE ai_models;
                 DROP TABLE ai_runtimes;
                 DROP TABLE asset_attributions;
                 DROP TABLE archive_entries;
                 DROP TABLE backup_policy;
                 DROP TABLE map_snapshots;
                 DROP TABLE map_features;
                 DROP TABLE map_markers;
                 DROP TABLE map_layers;
                 DROP TABLE maps;
                 ALTER TABLE entity_references DROP COLUMN reveal_json;
                 ALTER TABLE entity_references DROP COLUMN visibility;
                 ALTER TABLE wiki_fields DROP COLUMN reveal_json;
                 ALTER TABLE entity_field_defs DROP COLUMN reveal_json;
                 ALTER TABLE wiki_entities DROP COLUMN reveal_json;",
            )
            .unwrap();
        connection.pragma_update(None, "user_version", 3).unwrap();
    }
    let reopened = Project::open(&root).unwrap();
    assert_eq!(reopened.snapshot().schema_version, 21);
    let results = reopened.search_wiki("Cartwright", 20).unwrap();
    assert_eq!(results.total, 1);
    assert_eq!(results.hits[0].entity_id, mara.id);
    assert_eq!(reopened.search_wiki("watchful", 20).unwrap().total, 1);
}

#[test]
fn edits_type_fields_and_keeps_entry_values_consistent() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let ship = project
        .create_entity_type(&NewEntityTypeInput {
            name: "Ship".into(),
            description: Some("A vessel.".into()),
            parent_template_id: None,
            fields: None,
        })
        .unwrap();
    assert!(ship.fields.is_empty());

    let with_field = project
        .create_entity_field(&ship.id, &field("oars", "Oars", "number"))
        .unwrap();
    assert_eq!(with_field.fields.len(), 1);
    assert_eq!(with_field.fields[0].field_key, "oars");

    let entity = project
        .create_entity(&NewEntityInput {
            type_id: ship.id.clone(),
            name: "Salt Wind".into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: Some(vec![FieldValueInput {
                field_key: "oars".into(),
                value: Some(json!(24)),
                visibility: None,
            }]),
        })
        .unwrap();
    assert_eq!(
        entity
            .fields
            .iter()
            .find(|field| field.field_key == "oars")
            .unwrap()
            .value,
        Some(json!(24))
    );

    let updated = project
        .update_entity_field(
            &ship.id,
            &with_field.fields[0].id,
            &NewFieldInput {
                field_key: "oars".into(),
                label: "Oar count".into(),
                field_type: "number".into(),
                required: Some(true),
                section: Some("Rigging".into()),
                ..NewFieldInput::default()
            },
        )
        .unwrap();
    assert_eq!(updated.fields[0].label, "Oar count");
    assert_eq!(updated.fields[0].section, "Rigging");
    assert!(updated.fields[0].required);
    let detail = project.entity(&entity.id).unwrap();
    let oars = detail
        .fields
        .iter()
        .find(|field| field.field_key == "oars")
        .unwrap();
    assert_eq!(oars.label, "Oar count");
    assert_eq!(oars.value, Some(json!(24)));
    assert_eq!(project.search_wiki("rigging", 20).unwrap().total, 1);

    let renamed = project
        .update_entity_type(
            &ship.id,
            &UpdateEntityTypeInput {
                name: Some("Sailing ship".into()),
                description: Some("A vessel with sails.".into()),
            },
        )
        .unwrap();
    assert_eq!(renamed.name, "Sailing ship");
    assert_eq!(renamed.description, "A vessel with sails.");

    let changed_key = project
        .update_entity_field(
            &ship.id,
            &with_field.fields[0].id,
            &NewFieldInput {
                field_key: "rowers".into(),
                label: "Oar count".into(),
                field_type: "number".into(),
                ..NewFieldInput::default()
            },
        )
        .unwrap_err();
    assert_eq!(changed_key.code, codes::INVALID_INPUT);

    let deleted = project
        .delete_entity_field(&ship.id, &with_field.fields[0].id)
        .unwrap();
    assert!(deleted.fields.is_empty());
    let detail = project.entity(&entity.id).unwrap();
    assert!(!detail.fields.iter().any(|field| field.field_key == "oars"));
    assert_eq!(project.search_wiki("rigging", 20).unwrap().total, 0);

    let location = project
        .entity_types()
        .unwrap()
        .into_iter()
        .find(|entity_type| entity_type.name == "Location")
        .unwrap();
    assert!(location.template_id.is_none());
    let location = project
        .create_entity_field(&location.id, &field("climate", "Climate", "text"))
        .unwrap();
    assert!(location.template_id.is_some());
    assert_eq!(location.fields.len(), 1);
}

#[test]
fn validates_field_editor_changes() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let ship = project
        .create_entity_type(&NewEntityTypeInput {
            name: "Ship".into(),
            description: None,
            parent_template_id: None,
            fields: Some(vec![field("oars", "Oars", "number")]),
        })
        .unwrap();
    let duplicate = project
        .create_entity_field(&ship.id, &field("oars", "More oars", "number"))
        .unwrap_err();
    assert_eq!(duplicate.code, codes::INVALID_INPUT);

    let bad_type = project
        .create_entity_field(&ship.id, &field("keel", "Keel", "quantum"))
        .unwrap_err();
    assert_eq!(bad_type.code, codes::INVALID_INPUT);

    let bad_update = project
        .update_entity_field(
            &ship.id,
            &ship.fields[0].id,
            &NewFieldInput {
                field_key: "oars".into(),
                label: "Oars".into(),
                field_type: "quantum".into(),
                ..NewFieldInput::default()
            },
        )
        .unwrap_err();
    assert_eq!(bad_update.code, codes::INVALID_INPUT);

    let duplicate_name = project
        .update_entity_type(
            &ship.id,
            &UpdateEntityTypeInput {
                name: Some("Character".into()),
                description: None,
            },
        )
        .unwrap_err();
    assert_eq!(duplicate_name.code, codes::INVALID_INPUT);
}

#[test]
fn deleting_an_entity_removes_its_relationships() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let keeper = create_character(&project, "Keeper");
    let warden = create_character(&project, "Warden");
    project
        .create_relationship(&NewRelationshipInput {
            from_entity_id: warden.clone(),
            to_entity_id: keeper.clone(),
            kind: "protects".into(),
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
    assert_eq!(project.entity(&warden).unwrap().relationships.len(), 1);

    project.delete_entity(&keeper).unwrap();

    assert!(project.entity(&keeper).is_err());
    assert!(project.entity(&warden).unwrap().relationships.is_empty());
    assert!(
        project
            .entities(None)
            .unwrap()
            .iter()
            .all(|entity| entity.name != "Keeper")
    );
}

#[test]
fn deleting_an_entity_can_remove_or_replace_manuscript_links() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let keeper = create_character(&project, "Keeper");
    let warden = create_character(&project, "Warden");
    let snapshot = project.snapshot();
    let chapter_id = snapshot.books[0].chapters[0].id.clone();
    project
        .save_document(
            &chapter_id,
            &format!("[Keeper](istorya://entity/{keeper}) keeps the road."),
            false,
        )
        .unwrap();

    project
        .delete_entity_with_options(
            &keeper,
            &DeleteEntityOptions {
                link_policy: Some("remove".into()),
                replacement_entity_id: None,
            },
        )
        .unwrap();
    assert_eq!(
        project.read_document(&chapter_id).unwrap().content,
        "Keeper keeps the road."
    );

    let healer = create_character(&project, "Healer");
    project
        .save_document(
            &chapter_id,
            &format!("[Healer](istorya://entity/{healer}) keeps the road."),
            false,
        )
        .unwrap();
    project
        .delete_entity_with_options(
            &healer,
            &DeleteEntityOptions {
                link_policy: Some("replace".into()),
                replacement_entity_id: Some(warden.clone()),
            },
        )
        .unwrap();
    assert_eq!(
        project.read_document(&chapter_id).unwrap().content,
        format!("[Warden](istorya://entity/{warden}) keeps the road.")
    );
}

#[test]
fn validates_field_rules_and_inherits_parent_template_fields() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let parent = project
        .create_entity_type(&NewEntityTypeInput {
            name: "Vessel".into(),
            description: None,
            parent_template_id: None,
            fields: Some(vec![NewFieldInput {
                field_key: "hull".into(),
                label: "Hull".into(),
                field_type: "text".into(),
                validation: Some(json!({ "maxLength": 4 })),
                ..NewFieldInput::default()
            }]),
        })
        .unwrap();
    let child = project
        .create_entity_type(&NewEntityTypeInput {
            name: "Longship".into(),
            description: None,
            parent_template_id: parent.template_id.clone(),
            fields: None,
        })
        .unwrap();
    let inherited = child
        .fields
        .iter()
        .find(|field| field.field_key == "hull")
        .unwrap()
        .clone();
    let overridden = project
        .update_entity_field(
            &child.id,
            &inherited.id,
            &NewFieldInput {
                field_key: "hull".into(),
                label: "Hull ribs".into(),
                field_type: "text".into(),
                validation: Some(json!({ "maxLength": 4 })),
                ..NewFieldInput::default()
            },
        )
        .unwrap();
    assert!(
        overridden
            .fields
            .iter()
            .any(|field| field.field_key == "hull" && field.label == "Hull ribs")
    );
    assert!(
        project
            .entity_types()
            .unwrap()
            .iter()
            .find(|item| item.id == parent.id)
            .unwrap()
            .fields
            .iter()
            .any(|field| field.field_key == "hull" && field.label == "Hull")
    );

    let entity = project
        .create_entity(&NewEntityInput {
            type_id: child.id.clone(),
            name: "Salt Wind".into(),
            summary: None,
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap();
    let too_long = project
        .update_entity(
            &entity.id,
            &UpdateEntityInput {
                name: None,
                summary: None,
                aliases: None,
                visibility: None,
                canon_branch_id: None,
                reveal: None,
                fields: Some(vec![FieldValueInput {
                    field_key: "hull".into(),
                    value: Some(json!("longer than four")),
                    visibility: None,
                }]),
            },
        )
        .unwrap_err();
    assert_eq!(too_long.code, codes::INVALID_INPUT);
}
