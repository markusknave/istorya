use istorya_core::ai::{AiGate, AiStatus};
use istorya_core::error::{IstoryaError, Result};
use istorya_core::index::SearchResults;
use istorya_core::integrity::IntegrityReport;
use istorya_core::manuscript::Document;
use istorya_core::project::{
    list_projects as scan_projects, Project, ProjectSnapshot, ProjectSummary, RecoveryView,
};
use std::path::Path;
use std::sync::{Mutex, PoisonError};
use tauri::State;

struct AppState {
    settings: Mutex<SettingsStore>,
    gate: Mutex<AiGate>,
    project: Mutex<Option<Project>>,
}

impl AppState {
    fn new() -> Self {
        let store = SettingsStore::new(SettingsStore::default_path());
        let settings = store.load().unwrap_or_default();
        let gate = AiGate::new(settings.ai_consent);
        Self {
            settings: Mutex::new(store),
            gate: Mutex::new(gate),
            project: Mutex::new(None),
        }
    }
}

fn poison<T>(_: PoisonError<T>) -> IstoryaError {
    IstoryaError::io("application state lock is poisoned")
}

fn with_project<T>(state: &AppState, action: impl FnOnce(&Project) -> Result<T>) -> Result<T> {
    let guard = state.project.lock().map_err(poison)?;
    let project = guard
        .as_ref()
        .ok_or_else(|| IstoryaError::invalid_project("open a project first"))?;
    action(project)
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<AppSettings> {
    state.settings.lock().map_err(poison)?.load()
}

#[tauri::command]
fn update_settings(state: State<'_, AppState>, patch: SettingsPatch) -> Result<AppSettings> {
    let settings = state.settings.lock().map_err(poison)?.update(patch)?;
    *state.gate.lock().map_err(poison)? = AiGate::new(settings.ai_consent);
    Ok(settings)
}

#[tauri::command]
fn ai_status(state: State<'_, AppState>) -> Result<AiStatus> {
    Ok(state.gate.lock().map_err(poison)?.status())
}

#[tauri::command]
fn list_projects(state: State<'_, AppState>) -> Result<Vec<ProjectSummary>> {
    let settings = state.settings.lock().map_err(poison)?.load()?;
    Ok(scan_projects(Path::new(&settings.project_root)))
}

#[tauri::command]
fn create_project(
    state: State<'_, AppState>,
    root: String,
    title: String,
    author: String,
) -> Result<ProjectSnapshot> {
    let project = Project::create(Path::new(&root), &title, &author)?;
    let snapshot = project.snapshot();
    *state.project.lock().map_err(poison)? = Some(project);
    Ok(snapshot)
}

#[tauri::command]
fn open_project(state: State<'_, AppState>, path: String) -> Result<ProjectSnapshot> {
    let project = Project::open(Path::new(&path))?;
    let snapshot = project.snapshot();
    *state.project.lock().map_err(poison)? = Some(project);
    Ok(snapshot)
}

#[tauri::command]
fn close_project(state: State<'_, AppState>) -> Result<()> {
    *state.project.lock().map_err(poison)? = None;
    Ok(())
}

#[tauri::command]
fn check_integrity(state: State<'_, AppState>) -> Result<IntegrityReport> {
    with_project(&state, |project| Ok(project.integrity()))
}

#[tauri::command]
fn read_document(state: State<'_, AppState>, document_id: String) -> Result<Document> {
    with_project(&state, |project| project.read_document(&document_id))
}

#[tauri::command]
fn search_project(
    state: State<'_, AppState>,
    query: String,
    limit: Option<usize>,
) -> Result<SearchResults> {
    with_project(&state, |project| {
        project.search(&query, limit.unwrap_or(50))
    })
}

#[tauri::command]
fn save_document(
    state: State<'_, AppState>,
    document_id: String,
    content: String,
) -> Result<Document> {
    with_project(&state, |project| {
        project.save_document(&document_id, &content, false)
    })
}

#[tauri::command]
fn checkpoint_document(
    state: State<'_, AppState>,
    document_id: String,
    content: String,
) -> Result<()> {
    with_project(&state, |project| project.checkpoint(&document_id, &content))
}

#[tauri::command]
fn list_recovery(state: State<'_, AppState>) -> Result<Vec<RecoveryView>> {
    with_project(&state, |project| Ok(project.recovery_entries()))
}

#[tauri::command]
fn discard_recovery(state: State<'_, AppState>, document_id: String) -> Result<()> {
    with_project(&state, |project| project.discard_recovery(&document_id))
}

#[tauri::command]
fn restore_recovery(state: State<'_, AppState>, document_id: String) -> Result<Document> {
    with_project(&state, |project| project.restore_recovery(&document_id))
}

#[tauri::command]
fn list_versions(state: State<'_, AppState>, document_id: String) -> Result<Vec<VersionInfo>> {
    with_project(&state, |project| project.versions(&document_id))
}

#[tauri::command]
fn read_version(
    state: State<'_, AppState>,
    document_id: String,
    version_id: String,
) -> Result<String> {
    with_project(&state, |project| {
        project.read_version(&document_id, &version_id)
    })
}

#[tauri::command]
fn restore_version(
    state: State<'_, AppState>,
    document_id: String,
    version_id: String,
) -> Result<Document> {
    with_project(&state, |project| {
        project.restore_version(&document_id, &version_id)
    })
}

#[tauri::command]
fn create_book(state: State<'_, AppState>, title: String) -> Result<Document> {
    with_project(&state, |project| project.create_book(&title, None))
}

#[tauri::command]
fn create_chapter(state: State<'_, AppState>, book_id: String, title: String) -> Result<Document> {
    with_project(&state, |project| {
        project.create_chapter(&book_id, &title, None)
    })
}

#[tauri::command]
fn create_scene(state: State<'_, AppState>, chapter_id: String, title: String) -> Result<Document> {
    with_project(&state, |project| {
        project.create_scene(&chapter_id, &title, None)
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            ai_status,
            list_projects,
            create_project,
            open_project,
            close_project,
            check_integrity,
            read_document,
            search_project,
            save_document,
            checkpoint_document,
            list_recovery,
            discard_recovery,
            restore_recovery,
            list_versions,
            read_version,
            restore_version,
            create_book,
            create_chapter,
            create_scene,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Istorya");
}
