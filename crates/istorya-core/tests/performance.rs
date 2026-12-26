use istorya_core::project::Project;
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
