use istorya_core::project::Project;
use std::path::Path;
use tempfile::tempdir;

fn create_project(dir: &Path) -> Project {
    Project::create(&dir.join("Salt Road"), "The Salt Road", "A. Writer").unwrap()
}

#[test]
fn canon_branches_start_default_and_persist_a_new_default() {
    let dir = tempdir().unwrap();
    let project = create_project(dir.path());
    let initial = project.canon_branches().unwrap();
    assert_eq!(initial.len(), 1);
    assert!(initial[0].is_default);

    let branch = project
        .create_canon_branch("Alternate history", None)
        .unwrap();
    assert!(!branch.is_default);
    assert_eq!(project.canon_branches().unwrap().len(), 2);
    project.set_default_canon_branch(&branch.id).unwrap();

    let reopened = Project::open(project.root()).unwrap();
    let branches = reopened.canon_branches().unwrap();
    assert_eq!(branches.len(), 2);
    let selected = branches.iter().find(|item| item.id == branch.id).unwrap();
    assert!(selected.is_default);
    assert_eq!(selected.name, "Alternate history");
    assert!(branches.iter().filter(|item| item.is_default).count() == 1);
}
