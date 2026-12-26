use istorya_core::project::Project;
use tempfile::tempdir;

#[test]
fn offline_language_check_finds_common_mechanical_issues() {
    let dir = tempdir().unwrap();
    let project =
        Project::create(&dir.path().join("Salt Road"), "The Salt Road", "A. Writer").unwrap();
    let chapter = project.scan().books[0].chapters[0].id.clone();
    project
        .save_document(
            &chapter,
            "The the road  , then word,next and ( spaced ) and a pause.\n\n```\nThe the , code block\n```\n\nWait!! Look.\n",
            false,
        )
        .unwrap();

    let issues = project.language_check().unwrap();
    let messages = issues
        .iter()
        .map(|issue| issue.message.as_str())
        .collect::<Vec<_>>();
    assert!(
        messages
            .iter()
            .any(|message| message.contains("Repeated word: \"the\"")),
        "{messages:?}"
    );
    assert!(
        messages
            .iter()
            .any(|message| message.contains("Remove the space before \",\"")),
        "{messages:?}"
    );
    assert!(
        messages
            .iter()
            .any(|message| message.contains("Add a space after \",\"")),
        "{messages:?}"
    );
    assert!(
        messages
            .iter()
            .any(|message| message.contains("Repeated punctuation: \"!!\"")),
        "{messages:?}"
    );
    assert!(
        messages
            .iter()
            .any(|message| message.contains("Repeated spaces.")),
        "{messages:?}"
    );
    assert!(
        messages
            .iter()
            .any(|message| message.contains("Remove the space after \"(\"")),
        "{messages:?}"
    );
    assert!(
        messages
            .iter()
            .any(|message| message.contains("Remove the space before \")\"")),
        "{messages:?}"
    );
    assert!(
        issues
            .iter()
            .all(|issue| !issue.excerpt.contains("code block")),
        "code block content should be skipped"
    );
    assert!(
        issues
            .iter()
            .all(|issue| issue.kind == "grammar" || issue.kind == "punctuation")
    );
}
