use istorya_core::project::{MANIFEST_FILE, Project};
use rusqlite::Connection;
use std::path::Path;
use tempfile::tempdir;

fn create_project(dir: &Path) -> Project {
    Project::create(&dir.join("Salt Road"), "The Salt Road", "A. Writer").unwrap()
}

#[test]
fn indexes_and_finds_manuscript_text() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(
            &chapter_id,
            "The salt road ran north until the maps gave out.",
            false,
        )
        .unwrap();

    let results = project.search("salt", 20).unwrap();
    assert_eq!(results.total, 1);
    assert_eq!(results.hits.len(), 1);
    assert_eq!(results.hits[0].doc_id, chapter_id);
    assert_eq!(results.hits[0].doc_type, "chapter");
    assert_eq!(results.hits[0].title, "Chapter One");
    assert!(results.hits[0].snippet.to_lowercase().contains("salt"));

    let upper = project.search("SALT", 20).unwrap();
    assert_eq!(upper.total, 1);
    let prefix = project.search("sal", 20).unwrap();
    assert_eq!(prefix.total, 1);
}

#[test]
fn searches_titles_and_content_and_reindexes_saves() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let book_id = project.snapshot().books[0].id.clone();
    let first = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&first, "The mill road floods in spring.", false)
        .unwrap();
    let second = project
        .create_chapter(&book_id, "Maps and borders", None)
        .unwrap();
    project
        .save_document(&second.id, "A second chapter about maps.", false)
        .unwrap();

    let hits = project.search("maps", 20).unwrap();
    assert_eq!(hits.total, 1, "one document matches in title and body");
    assert_eq!(hits.hits.len(), 1);
    assert_eq!(hits.hits[0].title, "Maps and borders");
    assert_eq!(project.search("borders", 20).unwrap().total, 1);
    assert_eq!(project.search("second", 20).unwrap().total, 1);

    project
        .save_document(&first, "The mill road is dry.", false)
        .unwrap();
    assert_eq!(project.search("floods", 20).unwrap().total, 0);
    assert_eq!(project.search("dry", 20).unwrap().total, 1);
}

#[test]
fn limits_results_but_reports_total() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let book_id = project.snapshot().books[0].id.clone();
    let first = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&first, "salt salt salt", false)
        .unwrap();
    let second = project
        .create_chapter(&book_id, "Salt again", None)
        .unwrap();
    project
        .save_document(&second.id, "more salt", false)
        .unwrap();

    let results = project.search("salt", 1).unwrap();
    assert_eq!(results.total, 2);
    assert_eq!(results.hits.len(), 1);
}

#[test]
fn ignores_empty_and_punctuation_only_queries() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    for query in ["", "   ", "***", "--"] {
        let results = project.search(query, 20).unwrap();
        assert_eq!(results.total, 0, "query {query:?}");
        assert!(results.hits.is_empty());
    }
    assert_eq!(project.search("salt-road!", 20).unwrap().total, 0);
}

#[test]
fn reindex_is_incremental_and_removes_stale_documents() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let book_id = project.snapshot().books[0].id.clone();
    let first = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&first, "One chapter.", false)
        .unwrap();
    let extra = project.create_chapter(&book_id, "Ephemeral", None).unwrap();

    let report = project.reindex().unwrap();
    assert_eq!(report.indexed, 0);
    assert!(report.unchanged >= 2);
    assert_eq!(report.removed, 0);

    std::fs::remove_file(project.root().join(&extra.path)).unwrap();
    let reopened = Project::open(project.root()).unwrap();
    assert_eq!(reopened.search("ephemeral", 20).unwrap().total, 0);
    assert_eq!(
        reopened.search("one chapter", 20).unwrap().hits[0].doc_id,
        first
    );
}

#[test]
fn migrates_a_version_one_database_and_builds_the_index() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter_id, "The salt road survives migration.", false)
        .unwrap();
    let root = project.root().to_path_buf();
    drop(project);

    for name in ["istorya.db", "istorya.db-wal", "istorya.db-shm"] {
        let path = root.join(name);
        let _ = std::fs::remove_file(path);
    }
    {
        let connection = Connection::open(root.join("istorya.db")).unwrap();
        connection
            .execute_batch(include_str!("../src/schema_v1.sql"))
            .unwrap();
        connection.pragma_update(None, "user_version", 1).unwrap();
    }

    let reopened = Project::open(&root).unwrap();
    assert_eq!(reopened.snapshot().schema_version, 19);
    assert_eq!(reopened.entity_types().unwrap().len(), 14);
    let results = reopened.search("migration", 20).unwrap();
    assert_eq!(results.total, 1);

    let backups: Vec<_> = std::fs::read_dir(root.join(".istorya/backups"))
        .unwrap()
        .flatten()
        .collect();
    assert!(!backups.is_empty(), "migration must leave a backup");
}

#[test]
fn index_tables_are_present_after_creation() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let connection = Connection::open(project.root().join("istorya.db")).unwrap();
    let fts: i64 = connection
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE name = 'manuscript_fts'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(fts, 1);
    let manifest = project.root().join(MANIFEST_FILE);
    assert!(manifest.is_file());
}

#[test]
fn supports_quoted_phrases() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter_id, "The salt road ran north.", false)
        .unwrap();

    assert_eq!(project.search("\"salt road\"", 20).unwrap().total, 1);
    assert_eq!(project.search("\"road salt\"", 20).unwrap().total, 0);
    assert_eq!(project.search("\"salt north\"", 20).unwrap().total, 0);
    assert_eq!(project.search("salt \"road ran\"", 20).unwrap().total, 1);
}

#[test]
fn filters_manuscript_searches_by_document_type() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter_id, "The salt road ran north.", false)
        .unwrap();

    assert_eq!(project.search("type:chapter salt", 20).unwrap().total, 1);
    assert_eq!(project.search("type:scene salt", 20).unwrap().total, 0);
    assert_eq!(project.search("type:book salt", 20).unwrap().total, 0);
}

#[test]
fn filters_searches_to_title_or_body() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter_id, "The salt road ran north.", false)
        .unwrap();

    assert_eq!(project.search("title:chapter", 20).unwrap().total, 1);
    assert_eq!(project.search("title:salt", 20).unwrap().total, 0);
    assert_eq!(project.search("body:salt", 20).unwrap().total, 1);
    assert_eq!(project.search("body:one", 20).unwrap().total, 0);
    assert_eq!(
        project.search("title:chapter body:salt", 20).unwrap().total,
        1
    );
    assert_eq!(
        project.search("title:\"chapter one\"", 20).unwrap().total,
        1
    );
    assert_eq!(
        project.search("title:\"one chapter\"", 20).unwrap().total,
        0
    );
    assert_eq!(project.search("body:\"salt road\"", 20).unwrap().total, 1);
    assert_eq!(project.search("body:\"road salt\"", 20).unwrap().total, 0);
}

#[test]
fn searches_research_and_attachment_files() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let root = dir.path().join("Salt Road");
    std::fs::create_dir_all(root.join("research")).unwrap();
    std::fs::write(
        root.join("research").join("tide-tables.md"),
        "The spring tide crosses the salt road at dusk.",
    )
    .unwrap();

    let results = project.search("tide", 20).unwrap();
    assert_eq!(results.hits.len(), 0);
    assert_eq!(results.files.len(), 1);
    assert_eq!(results.files[0].kind, "research");
    assert!(results.files[0].path.contains("research/tide-tables.md"));
    assert_eq!(results.total, 1);

    std::fs::create_dir_all(root.join("assets")).unwrap();
    std::fs::write(
        root.join("assets").join("harbor-map.md"),
        "Harbor sounding notes for the northern docks.",
    )
    .unwrap();
    let assets = project.search("harbor", 20).unwrap();
    assert_eq!(assets.files.len(), 1);
    assert_eq!(assets.files[0].kind, "attachment");
}
