use istorya_core::project::Project;
use istorya_core::wiki::NewEntityInput;
use std::time::Instant;
use tempfile::tempdir;

#[test]
fn series_scale_indexing_and_search_stay_interactive() {
    let dir = tempdir().unwrap();
    let project =
        Project::create(&dir.path().join("Salt Road"), "The Salt Road", "A. Writer").unwrap();
    let book_id = project.snapshot().books[0].id.clone();
    let started = Instant::now();
    for index in 0..40 {
        let chapter = project
            .create_chapter(&book_id, &format!("Chapter {index:02}"), None)
            .unwrap();
        project
            .save_document(
                &chapter.id,
                &format!("Chapter {index} follows the salt road through the northern tide tables."),
                false,
            )
            .unwrap();
    }
    let writing = started.elapsed();
    let snapshot = project.snapshot();
    assert_eq!(snapshot.books[0].chapters.len(), 41);
    assert!(snapshot.total_words >= 400);
    let search_started = Instant::now();
    let results = project.search("tide", 50).unwrap();
    let searching = search_started.elapsed();
    assert_eq!(results.hits.len(), 40);
    assert!(
        writing.as_secs_f64() < 10.0,
        "writing 40 chapters took {writing:?}"
    );
    assert!(
        searching.as_secs_f64() < 2.0,
        "searching 41 documents took {searching:?}"
    );
}

#[test]
fn fifty_chapter_project_open_load_and_queries_measure() {
    let dir = tempdir().unwrap();
    let project =
        Project::create(&dir.path().join("Fifty Roads"), "Fifty Roads", "A. Writer").unwrap();
    let root = project.root().to_path_buf();
    let book_id = project.snapshot().books[0].id.clone();
    let started = Instant::now();
    for index in 0..49 {
        let chapter = project
            .create_chapter(&book_id, &format!("Chapter {index:02}"), None)
            .unwrap();
        project
            .save_document(
                &chapter.id,
                &format!(
                    "Chapter {index} follows the salt road through northern tide tables and harbor roads."
                ),
                false,
            )
            .unwrap();
    }
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();
    let entity_type = project
        .entity_types()
        .unwrap()
        .into_iter()
        .find(|entity_type| entity_type.name == "Character")
        .unwrap();
    project
        .create_entity(&NewEntityInput {
            type_id: entity_type.id,
            name: "Mara Venn".into(),
            summary: Some("A tide cartographer.".into()),
            aliases: None,
            visibility: None,
            fields: None,
        })
        .unwrap();
    let writing = started.elapsed();
    drop(project);

    let started = Instant::now();
    let reopened = Project::open(&root).unwrap();
    let opening = started.elapsed();
    assert_eq!(reopened.snapshot().books[0].chapters.len(), 50);

    let started = Instant::now();
    let chapter = reopened.read_document(&chapter_id).unwrap();
    let loading = started.elapsed();
    assert_eq!(chapter.id, chapter_id);

    let started = Instant::now();
    let results = reopened.search("tide", 100).unwrap();
    let searching = started.elapsed();
    assert_eq!(results.hits.len(), 49);

    let started = Instant::now();
    let wiki = reopened.search_wiki("cartographer", 20).unwrap();
    let wiki_searching = started.elapsed();
    assert!(wiki.total >= 1);

    eprintln!(
        "PERF dev-baseline writing_49_chapters={:.1}ms open_50_chapters={:.1}ms read_chapter={:.1}ms search_49_docs={:.1}ms wiki_query={:.1}ms",
        writing.as_secs_f64() * 1000.0,
        opening.as_secs_f64() * 1000.0,
        loading.as_secs_f64() * 1000.0,
        searching.as_secs_f64() * 1000.0,
        wiki_searching.as_secs_f64() * 1000.0,
    );
    assert!(
        writing.as_secs_f64() < 20.0,
        "writing 49 chapters took {writing:?}"
    );
    assert!(
        opening.as_secs_f64() < 2.0,
        "opening 50 chapters took {opening:?}"
    );
    assert!(
        loading.as_secs_f64() < 1.0,
        "reading a chapter took {loading:?}"
    );
    assert!(
        searching.as_secs_f64() < 2.0,
        "searching 50 documents took {searching:?}"
    );
    assert!(
        wiki_searching.as_secs_f64() < 2.0,
        "wiki search took {wiki_searching:?}"
    );
}
