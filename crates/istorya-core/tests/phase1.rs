use istorya_core::error::codes;
use istorya_core::project::{MANIFEST_FILE, Project, list_projects};
use std::path::Path;
use tempfile::tempdir;

fn create_project(dir: &Path) -> Project {
    Project::create(&dir.join("Salt Road"), "The Salt Road", "A. Writer").unwrap()
}

#[test]
fn creates_manifest_database_and_starter_tree() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    assert!(project.root().join(MANIFEST_FILE).is_file());
    assert!(project.root().join("istorya.db").is_file());
    assert!(project.root().join("manuscript/books").is_dir());
    assert!(project.root().join(".istorya/recovery").is_dir());

    let snapshot = project.snapshot();
    assert_eq!(snapshot.books.len(), 1);
    assert_eq!(snapshot.books[0].chapters.len(), 1);
    assert_eq!(snapshot.books[0].chapters[0].title, "Chapter One");
    assert_eq!(snapshot.total_words, 0);
    assert!(snapshot.integrity.ok, "{:?}", snapshot.integrity.issues);
    assert_eq!(snapshot.schema_version, 16);
}

#[test]
fn saves_content_and_reloads_from_disk() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();

    let saved = project
        .save_document(&chapter_id, "The road was white with salt.", false)
        .unwrap();
    assert_eq!(saved.word_count, 6);
    assert!(saved.char_count > 0);

    let reopened = Project::open(project.root()).unwrap();
    let document = reopened.read_document(&chapter_id).unwrap();
    assert_eq!(document.content, "The road was white with salt.");
    assert_eq!(document.title, "Chapter One");

    let versions = reopened.versions(&chapter_id).unwrap();
    assert_eq!(versions.len(), 1, "first save records a version");
}

#[test]
fn versions_are_throttled_then_forced() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();

    project.save_document(&chapter_id, "first", false).unwrap();
    project.save_document(&chapter_id, "second", false).unwrap();
    assert_eq!(project.versions(&chapter_id).unwrap().len(), 1);

    project.save_document(&chapter_id, "third", true).unwrap();
    assert_eq!(project.versions(&chapter_id).unwrap().len(), 2);
}

#[test]
fn version_restore_brings_old_text_back() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();

    project
        .save_document(&chapter_id, "version one", true)
        .unwrap();
    project
        .save_document(&chapter_id, "version two", true)
        .unwrap();
    let versions = project.versions(&chapter_id).unwrap();
    let oldest = versions.last().unwrap();

    let restored = project.restore_version(&chapter_id, &oldest.id).unwrap();
    assert_eq!(restored.content, "version one");
    assert_eq!(
        project.read_document(&chapter_id).unwrap().content,
        "version one"
    );
}

#[test]
fn recovery_journal_survives_restart_and_restores() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter_id, "saved text", false)
        .unwrap();
    project.checkpoint(&chapter_id, "unsaved text").unwrap();

    let reopened = Project::open(project.root()).unwrap();
    let pending = reopened.recovery_entries();
    assert_eq!(pending.len(), 1);
    assert_eq!(pending[0].content, "unsaved text");
    assert_eq!(pending[0].title, "Chapter One");

    let restored = reopened.restore_recovery(&chapter_id).unwrap();
    assert_eq!(restored.content, "unsaved text");
    assert!(reopened.recovery_entries().is_empty());
}

#[test]
fn checkpoint_matching_saved_text_is_discarded() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();
    project
        .save_document(&chapter_id, "same text", false)
        .unwrap();
    project.checkpoint(&chapter_id, "same text").unwrap();
    assert!(project.recovery_entries().is_empty());
}

#[test]
fn creates_scenes_in_order() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();

    let first = project
        .create_scene(&chapter_id, "First scene", None)
        .unwrap();
    let second = project
        .create_scene(&chapter_id, "Second scene", None)
        .unwrap();
    assert_eq!(first.order, 1);
    assert_eq!(second.order, 2);

    let snapshot = project.snapshot();
    let scenes = &snapshot.books[0].chapters[0].scenes;
    assert_eq!(scenes.len(), 2);
    assert_eq!(scenes[1].title, "Second scene");
}

#[test]
fn rejects_non_empty_target_folder() {
    let dir = tempdir().unwrap();
    std::fs::write(dir.path().join("keep.txt"), "x").unwrap();
    let error = Project::create(dir.path(), "Nope", "").unwrap_err();
    assert_eq!(error.code, codes::INVALID_PROJECT);
}

#[test]
fn rejects_newer_format_version() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let manifest_path = project.root().join(MANIFEST_FILE);
    let text = std::fs::read_to_string(&manifest_path).unwrap();
    let replaced = text.replace("format_version: 1", "format_version: 99");
    std::fs::write(&manifest_path, replaced).unwrap();

    let error = Project::open(project.root()).unwrap_err();
    assert_eq!(error.code, codes::UNSUPPORTED_FORMAT);
}

#[test]
fn rejects_nonstandard_format_v1_paths() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let manifest_path = project.root().join(MANIFEST_FILE);
    let text = std::fs::read_to_string(&manifest_path).unwrap();
    let replaced = text.replace("manuscript: manuscript", "manuscript: prose");
    assert_ne!(text, replaced, "manifest layout changed");
    std::fs::write(&manifest_path, replaced).unwrap();

    let error = Project::open(project.root()).unwrap_err();
    assert_eq!(error.code, codes::INVALID_PROJECT);
}

#[test]
fn rejects_folder_without_manifest() {
    let dir = tempdir().unwrap();
    let error = Project::open(dir.path()).unwrap_err();
    assert_eq!(error.code, codes::INVALID_PROJECT);
}

#[test]
fn lists_projects_with_word_counts() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.root().to_path_buf();
    let reopened = Project::open(&chapter_id).unwrap();
    let chapter = reopened.snapshot().books[0].chapters[0].id.clone();
    reopened
        .save_document(&chapter, "one two three", false)
        .unwrap();

    let projects = list_projects(dir.path());
    assert_eq!(projects.len(), 1);
    assert_eq!(projects[0].title, "The Salt Road");
    assert_eq!(projects[0].word_count, 3);
    assert!(projects[0].updated_at.is_some());
}

#[test]
fn unknown_document_and_checkpoint_fail_cleanly() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let missing = "11111111-1111-4111-8111-111111111111";
    assert_eq!(
        project.read_document(missing).unwrap_err().code,
        codes::NOT_FOUND
    );
    assert_eq!(
        project.checkpoint(missing, "x").unwrap_err().code,
        codes::NOT_FOUND
    );
}

#[test]
fn no_temporary_files_are_left_behind() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let chapter_id = project.snapshot().books[0].chapters[0].id.clone();
    project.save_document(&chapter_id, "text", false).unwrap();

    let mut leftovers = Vec::new();
    for entry in walk(project.root()) {
        let name = Path::new(&entry)
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or_default();
        if name.starts_with(".tmp") {
            leftovers.push(entry);
        }
    }
    assert!(leftovers.is_empty(), "{leftovers:?}");
}

fn walk(root: &Path) -> Vec<String> {
    let mut files = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
            } else {
                files.push(path.to_string_lossy().into_owned());
            }
        }
    }
    files
}
