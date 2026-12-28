use istorya_core::ai::{AiGate, AiStatus};
use istorya_core::ai_eval::{self, EvalResult};
use istorya_core::ai_manager::{
    self, AiAssignmentView, AiAssistantResult, AiContextProfileView, AiContextResult,
    AiFindingView, AiIndexStatus, AiJobView, AiModelView, AiPermissionView, AiRuntimeView,
    AiScheduleView, DetectedRuntime, NewAiFindingInput,
};
use istorya_core::archive::ArchiveEntry;
use istorya_core::attribution::{AssetAttributionInput, AssetAttributionView};
use istorya_core::backup::{local_backup_key, BackupEntry, BackupPolicy, BackupPreview};
use istorya_core::error::{IstoryaError, Result};
use istorya_core::graph::RelationshipGraphView;
use istorya_core::index::SearchResults;
use istorya_core::integrity::IntegrityReport;
use istorya_core::language::LanguageIssueView;
use istorya_core::manuscript::Document;
use istorya_core::map::{
    MapContinuityIssue, MapFeatureView, MapLayerView, MapMarkerView, MapSnapshotSummary,
    MapSummary, MapView, NewMapFeatureInput, NewMapInput, NewMapMarkerInput, UpdateMapFeatureInput,
    UpdateMapInput, UpdateMapMarkerInput,
};
use istorya_core::mentions::MentionView;
use istorya_core::project::{
    list_projects as scan_projects, CanonBranch, Project, ProjectSnapshot, ProjectSummary,
    RecoveryView,
};
use istorya_core::reader::{
    ProgressionImpactView, ReaderAnnotationView, ReaderBookmarkView, ReaderProfileView,
    ReaderSearchResults, ReaderView, SpoilerAuditView, SpoilerDecisionView,
};
use istorya_core::settings::{AppSettings, SettingsPatch, SettingsStore};
use istorya_core::sync::{read_sync_state, ProjectManifest};
use istorya_core::updater::UpdateChannel;
use istorya_core::versions::VersionInfo;
use istorya_core::wiki::{
    DeleteEntityOptions, EntityDetail, EntityReferenceView, EntitySummary, EntityType,
    NewEntityInput, NewEntityReferenceInput, NewEntityTypeInput, NewFieldInput,
    NewRelationshipInput, RelationshipView, UpdateEntityInput, UpdateEntityTypeInput,
    UpdateRelationshipInput, WikiSearchResults,
};
use istorya_sync::client::{pair as pair_device, server_url, SyncClient};
use istorya_sync::engine::{
    download_project as download_sync_project, link_project, sync_all_projects,
    sync_project as run_sync_project,
};
use istorya_sync::protocol::{HostStatus, PairingOffer, RemoteProject, SyncOutcome};
use istorya_sync::review::{
    list_conflicts, resolve_conflict, review_conflict, ConflictResolutionInput,
    ConflictResolutionReport, ConflictReviewView, ConflictSummary,
};
use istorya_sync::SyncError;
#[cfg(not(target_os = "android"))]
use istorya_sync::SyncHost;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};
use tauri::State;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfoView {
    current_version: String,
    version: String,
    notes: Option<String>,
    published_at: Option<i64>,
    channel: UpdateChannel,
    confirmation_token: String,
}

struct UpdateToken {
    token: String,
    channel: UpdateChannel,
    version: String,
}

const MAX_APP_LOCK_FAILURES: u32 = 5;
const APP_LOCK_COOLDOWN: Duration = Duration::from_secs(30);

struct AppState {
    settings: Mutex<SettingsStore>,
    gate: Mutex<AiGate>,
    project: Mutex<Option<Project>>,
    open_root: Arc<Mutex<Option<PathBuf>>>,
    update_token: Mutex<Option<UpdateToken>>,
    locked: Mutex<bool>,
    lock_failures: Mutex<u32>,
    lock_next_attempt: Mutex<Option<Instant>>,
}

impl AppState {
    #[cfg(not(target_os = "android"))]
    fn new() -> Self {
        Self::with_paths(SettingsStore::default_path(), None)
    }

    fn with_paths(settings_path: std::path::PathBuf, mobile_project_root: Option<&Path>) -> Self {
        let store = SettingsStore::new(settings_path);
        let mut settings = store.load().unwrap_or_default();
        if let Some(root) = mobile_project_root {
            let default_root = istorya_core::settings::default_project_root();
            if settings.project_root == default_root {
                settings.project_root = root.to_string_lossy().into_owned();
                let _ = store.save(&settings);
            }
        }
        let gate = AiGate::new(settings.ai_consent);
        let locked = store.app_lock_status();
        Self {
            settings: Mutex::new(store),
            gate: Mutex::new(gate),
            project: Mutex::new(None),
            open_root: Arc::new(Mutex::new(None)),
            update_token: Mutex::new(None),
            locked: Mutex::new(locked),
            lock_failures: Mutex::new(0),
            lock_next_attempt: Mutex::new(None),
        }
    }
}

fn poison<T>(_: PoisonError<T>) -> IstoryaError {
    IstoryaError::io("application state lock is poisoned")
}

fn ensure_unlocked(state: &AppState) -> Result<()> {
    if *state.locked.lock().map_err(poison)? {
        return Err(IstoryaError::invalid_input("app is locked"));
    }
    Ok(())
}

fn with_ai_project<T>(
    state: &AppState,
    action: impl FnOnce(&Project, &AiGate) -> Result<T>,
) -> Result<T> {
    ensure_unlocked(state)?;
    let gate = state.gate.lock().map_err(poison)?;
    let guard = state.project.lock().map_err(poison)?;
    let project = guard
        .as_ref()
        .ok_or_else(|| IstoryaError::invalid_project("open a project first"))?;
    action(project, &gate)
}

fn with_project<T>(state: &AppState, action: impl FnOnce(&Project) -> Result<T>) -> Result<T> {
    ensure_unlocked(state)?;
    let guard = state.project.lock().map_err(poison)?;
    let project = guard
        .as_ref()
        .ok_or_else(|| IstoryaError::invalid_project("open a project first"))?;
    action(project)
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn update_endpoint(channel: UpdateChannel) -> Result<url::Url> {
    channel
        .manifest_url()
        .parse()
        .map_err(|error| IstoryaError::io(format!("invalid update endpoint: {error}")))
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn build_updater(
    app: &tauri::AppHandle,
    channel: UpdateChannel,
) -> Result<tauri_plugin_updater::Updater> {
    use tauri_plugin_updater::UpdaterExt;
    let endpoint = update_endpoint(channel)?;
    app.updater_builder()
        .endpoints(vec![endpoint])
        .map_err(|error| IstoryaError::io(format!("update endpoint rejected: {error}")))?
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|error| IstoryaError::io(format!("updater unavailable: {error}")))
}

#[tauri::command]
async fn updater_check(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<UpdateInfoView>> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        ensure_unlocked(&state)?;
        let channel = state
            .settings
            .lock()
            .map_err(poison)?
            .load()?
            .update_channel;
        let updater = build_updater(&app, channel)?;
        let update = updater
            .check()
            .await
            .map_err(|error| IstoryaError::io(format!("update check failed: {error}")))?;
        let Some(update) = update else {
            *state.update_token.lock().map_err(poison)? = None;
            return Ok(None);
        };
        let confirmation_token = uuid::Uuid::new_v4().to_string();
        *state.update_token.lock().map_err(poison)? = Some(UpdateToken {
            token: confirmation_token.clone(),
            channel,
            version: update.version.clone(),
        });
        Ok(Some(UpdateInfoView {
            current_version: update.current_version,
            version: update.version,
            notes: update.body,
            published_at: update.date.map(|date| date.unix_timestamp()),
            channel,
            confirmation_token,
        }))
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, state);
        Err(IstoryaError::invalid_input(
            "updates are managed by the app store on mobile",
        ))
    }
}

#[tauri::command]
async fn updater_install(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    confirmation_token: String,
) -> Result<()> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        ensure_unlocked(&state)?;
        let expected = state
            .update_token
            .lock()
            .map_err(poison)?
            .take()
            .ok_or_else(|| IstoryaError::invalid_input("check for updates before installing"))?;
        if expected.token != confirmation_token {
            return Err(IstoryaError::invalid_input(
                "update confirmation does not match the checked update",
            ));
        }
        let channel = state
            .settings
            .lock()
            .map_err(poison)?
            .load()?
            .update_channel;
        if channel != expected.channel {
            return Err(IstoryaError::invalid_input(
                "update channel changed; check for updates again",
            ));
        }
        let updater = build_updater(&app, channel)?;
        let update = updater
            .check()
            .await
            .map_err(|error| IstoryaError::io(format!("update check failed: {error}")))?
            .ok_or_else(|| IstoryaError::not_found("no update is available for this channel"))?;
        if update.version != expected.version {
            return Err(IstoryaError::invalid_input(
                "available update changed; check for updates again",
            ));
        }
        update
            .download_and_install(|_, _| {}, || {})
            .await
            .map_err(|error| IstoryaError::io(format!("update install failed: {error}")))?;
        #[cfg(windows)]
        {
            Ok(())
        }
        #[cfg(not(windows))]
        {
            app.restart();
        }
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, state, confirmation_token);
        Err(IstoryaError::invalid_input(
            "updates are managed by the app store on mobile",
        ))
    }
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<AppSettings> {
    let mut settings = state.settings.lock().map_err(poison)?.load()?;
    if *state.locked.lock().map_err(poison)? {
        settings.sync_device_token = None;
        settings.sync_ca_pem = None;
    }
    Ok(settings)
}

#[tauri::command]
fn update_settings(state: State<'_, AppState>, patch: SettingsPatch) -> Result<AppSettings> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.update(patch)?;
    *state.gate.lock().map_err(poison)? = AiGate::new(settings.ai_consent);
    Ok(settings)
}

#[tauri::command]
fn app_lock_status(state: State<'_, AppState>) -> Result<bool> {
    Ok(state.settings.lock().map_err(poison)?.app_lock_status())
}

#[tauri::command]
fn set_app_lock_password(
    state: State<'_, AppState>,
    password: String,
    current_password: Option<String>,
) -> Result<bool> {
    ensure_unlocked(&state)?;
    state
        .settings
        .lock()
        .map_err(poison)?
        .set_app_lock(&password, current_password.as_deref())
}

#[tauri::command]
fn verify_app_lock_password(state: State<'_, AppState>, password: String) -> Result<bool> {
    if let Some(until) = *state.lock_next_attempt.lock().map_err(poison)? {
        if Instant::now() < until {
            return Err(IstoryaError::invalid_input(
                "too many attempts; wait before retrying",
            ));
        }
    }
    let verified = state
        .settings
        .lock()
        .map_err(poison)?
        .verify_app_lock(&password)?;
    if verified {
        *state.lock_failures.lock().map_err(poison)? = 0;
        *state.lock_next_attempt.lock().map_err(poison)? = None;
        *state.locked.lock().map_err(poison)? = false;
        return Ok(true);
    }
    let mut failures = state.lock_failures.lock().map_err(poison)?;
    *failures += 1;
    if *failures >= MAX_APP_LOCK_FAILURES {
        *failures = 0;
        *state.lock_next_attempt.lock().map_err(poison)? = Some(Instant::now() + APP_LOCK_COOLDOWN);
    }
    Ok(false)
}

#[tauri::command]
fn clear_app_lock_password(state: State<'_, AppState>, password: String) -> Result<bool> {
    let cleared = state
        .settings
        .lock()
        .map_err(poison)?
        .clear_app_lock(&password)?;
    if cleared {
        *state.locked.lock().map_err(poison)? = false;
    }
    Ok(cleared)
}

#[tauri::command]
fn lock_app(state: State<'_, AppState>) -> Result<()> {
    *state.locked.lock().map_err(poison)? = true;
    *state.update_token.lock().map_err(poison)? = None;
    Ok(())
}

#[tauri::command]
fn ai_run_check(
    state: State<'_, AppState>,
    profile_id: String,
    prompt: String,
) -> Result<AiFindingView> {
    with_ai_project(&state, |project, gate| {
        project.ai_run_check(gate, &profile_id, &prompt)
    })
}

#[tauri::command]
fn ai_run_language_check(
    state: State<'_, AppState>,
    profile_id: String,
    prompt: String,
) -> Result<AiFindingView> {
    with_ai_project(&state, |project, gate| {
        project.ai_run_language_check(gate, &profile_id, &prompt)
    })
}

#[tauri::command]
fn ai_evaluate(
    state: State<'_, AppState>,
    responses: std::collections::HashMap<String, String>,
) -> Result<Vec<EvalResult>> {
    let gate = state.gate.lock().map_err(poison)?;
    ai_eval::evaluate(&gate, &responses)
}

#[tauri::command]
fn ai_context(
    state: State<'_, AppState>,
    profile_id: String,
    query: String,
    limit: Option<usize>,
) -> Result<AiContextResult> {
    with_ai_project(&state, |project, gate| {
        project.ai_context(gate, &profile_id, &query, limit.unwrap_or(60))
    })
}

#[tauri::command]
fn ai_run_assistant(
    state: State<'_, AppState>,
    profile_id: String,
    task: String,
    prompt: String,
    limit: Option<usize>,
    context_profile_id: Option<String>,
) -> Result<AiAssistantResult> {
    with_ai_project(&state, |project, gate| {
        project.ai_run_assistant(
            gate,
            &profile_id,
            &task,
            &prompt,
            limit.unwrap_or(60),
            context_profile_id.as_deref(),
        )
    })
}

#[tauri::command]
fn ai_enqueue_job(
    state: State<'_, AppState>,
    task: String,
    prompt: String,
    profile_id: String,
    context_profile_id: Option<String>,
) -> Result<AiJobView> {
    with_ai_project(&state, |project, gate| {
        project.ai_enqueue_job(
            gate,
            &task,
            &prompt,
            &profile_id,
            context_profile_id.as_deref(),
        )
    })
}

#[tauri::command]
fn ai_permissions(state: State<'_, AppState>) -> Result<Vec<AiPermissionView>> {
    with_ai_project(&state, |project, gate| {
        ai_manager::permissions(project.db().connection(), gate)
    })
}

#[tauri::command]
fn ai_set_permission(state: State<'_, AppState>, capability: String, allowed: bool) -> Result<()> {
    with_ai_project(&state, |project, gate| {
        ai_manager::set_permission(project.db().connection(), gate, &capability, allowed)
    })
}

#[tauri::command]
fn ai_jobs(state: State<'_, AppState>, limit: Option<usize>) -> Result<Vec<AiJobView>> {
    with_ai_project(&state, |project, gate| {
        project.ai_jobs(gate, limit.unwrap_or(50))
    })
}

#[tauri::command]
fn ai_cancel_job(state: State<'_, AppState>, job_id: String) -> Result<()> {
    with_ai_project(&state, |project, gate| project.ai_cancel_job(gate, &job_id))
}

#[tauri::command]
fn ai_retry_job(state: State<'_, AppState>, job_id: String) -> Result<()> {
    with_ai_project(&state, |project, gate| project.ai_retry_job(gate, &job_id))
}

#[tauri::command]
fn ai_process_jobs(state: State<'_, AppState>, limit: Option<usize>) -> Result<Vec<AiJobView>> {
    with_ai_project(&state, |project, gate| {
        project.ai_process_jobs(gate, limit.unwrap_or(5))
    })
}

#[tauri::command]
fn ai_start_jobs(state: State<'_, AppState>, limit: Option<usize>) -> Result<()> {
    let (root, consent) = {
        let gate = state.gate.lock().map_err(poison)?;
        let guard = state.project.lock().map_err(poison)?;
        let project = guard
            .as_ref()
            .ok_or_else(|| IstoryaError::invalid_project("open a project first"))?;
        (project.root().to_path_buf(), gate.consent())
    };
    let limit = limit.unwrap_or(5);
    std::thread::spawn(move || {
        if let Ok(project) = Project::open(&root) {
            let gate = AiGate::new(consent);
            let _ = project.ai_process_jobs(&gate, limit);
        }
    });
    Ok(())
}

#[tauri::command]
fn ai_index_status(state: State<'_, AppState>) -> Result<AiIndexStatus> {
    with_ai_project(&state, |project, gate| {
        ai_manager::index_status(project.db().connection(), gate)
    })
}

#[tauri::command]
fn ai_reindex(state: State<'_, AppState>) -> Result<AiIndexStatus> {
    with_ai_project(&state, |project, gate| project.ai_reindex(gate))
}

#[tauri::command]
fn ai_context_profiles(state: State<'_, AppState>) -> Result<Vec<AiContextProfileView>> {
    with_ai_project(&state, |project, gate| {
        ai_manager::context_profiles(project.db().connection(), gate)
    })
}

#[tauri::command]
fn ai_save_context_profile(
    state: State<'_, AppState>,
    id: Option<String>,
    name: String,
    instructions: String,
) -> Result<AiContextProfileView> {
    with_ai_project(&state, |project, gate| {
        ai_manager::save_context_profile(
            project.db().connection(),
            gate,
            id.as_deref(),
            &name,
            &instructions,
        )
    })
}

#[tauri::command]
fn ai_detect_runtimes(state: State<'_, AppState>) -> Result<Vec<DetectedRuntime>> {
    with_ai_project(&state, |_, gate| ai_manager::detect_runtimes(gate))
}

#[tauri::command]
fn ai_list_runtimes(state: State<'_, AppState>) -> Result<Vec<AiRuntimeView>> {
    with_ai_project(&state, |project, gate| {
        ai_manager::list_runtimes(project.db().connection(), gate)
    })
}

#[tauri::command]
fn ai_add_runtime(
    state: State<'_, AppState>,
    kind: String,
    endpoint: String,
    label: String,
) -> Result<AiRuntimeView> {
    with_ai_project(&state, |project, gate| {
        ai_manager::add_runtime(project.db().connection(), gate, &kind, &endpoint, &label)
    })
}

#[tauri::command]
fn ai_refresh_runtime(state: State<'_, AppState>, runtime_id: String) -> Result<Vec<AiModelView>> {
    with_ai_project(&state, |project, gate| {
        ai_manager::refresh_runtime(project.db().connection(), gate, &runtime_id)
    })
}

#[tauri::command]
fn ai_register_model(
    state: State<'_, AppState>,
    runtime_id: String,
    name: String,
    display_name: String,
    context_size: Option<i64>,
) -> Result<AiModelView> {
    with_ai_project(&state, |project, gate| {
        ai_manager::register_model(
            project.db().connection(),
            gate,
            &runtime_id,
            &name,
            &display_name,
            context_size,
        )
    })
}

#[tauri::command]
fn ai_assignments(state: State<'_, AppState>) -> Result<Vec<AiAssignmentView>> {
    with_ai_project(&state, |project, gate| {
        ai_manager::assignments(project.db().connection(), gate)
    })
}

#[tauri::command]
fn ai_set_assignment(
    state: State<'_, AppState>,
    task: String,
    model_id: Option<String>,
) -> Result<()> {
    with_ai_project(&state, |project, gate| {
        ai_manager::set_assignment(project.db().connection(), gate, &task, model_id.as_deref())
    })
}

#[tauri::command]
fn ai_findings(state: State<'_, AppState>) -> Result<Vec<AiFindingView>> {
    with_ai_project(&state, |project, gate| {
        ai_manager::list_findings(project.db().connection(), gate)
    })
}

#[tauri::command]
fn ai_create_finding(
    state: State<'_, AppState>,
    input: NewAiFindingInput,
) -> Result<AiFindingView> {
    with_ai_project(&state, |project, gate| {
        ai_manager::create_finding(project.db().connection(), gate, &input)
    })
}

#[tauri::command]
fn ai_set_finding_status(
    state: State<'_, AppState>,
    finding_id: String,
    status: String,
) -> Result<()> {
    with_ai_project(&state, |project, gate| {
        ai_manager::set_finding_status(project.db().connection(), gate, &finding_id, &status)
    })
}

#[tauri::command]
fn ai_schedule(state: State<'_, AppState>) -> Result<AiScheduleView> {
    with_ai_project(&state, |project, gate| {
        ai_manager::schedule(project.db().connection(), gate)
    })
}

#[tauri::command]
fn ai_set_schedule(
    state: State<'_, AppState>,
    mode: String,
    interval_seconds: i64,
) -> Result<AiScheduleView> {
    with_ai_project(&state, |project, gate| {
        ai_manager::set_schedule(project.db().connection(), gate, &mode, interval_seconds)
    })
}

#[tauri::command]
fn ai_assistants() -> serde_json::Value {
    ai_manager::assistants()
}

#[tauri::command]
fn ai_status(state: State<'_, AppState>) -> Result<AiStatus> {
    Ok(state.gate.lock().map_err(poison)?.status())
}

#[tauri::command]
fn list_projects(state: State<'_, AppState>) -> Result<Vec<ProjectSummary>> {
    ensure_unlocked(&state)?;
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
    ensure_unlocked(&state)?;
    let project = Project::create(Path::new(&root), &title, &author)?;
    let snapshot = project.snapshot();
    *state.open_root.lock().map_err(poison)? = Some(project.root().to_path_buf());
    *state.project.lock().map_err(poison)? = Some(project);
    Ok(snapshot)
}

#[tauri::command]
fn open_project(state: State<'_, AppState>, path: String) -> Result<ProjectSnapshot> {
    ensure_unlocked(&state)?;
    let project = Project::open(Path::new(&path))?;
    let snapshot = project.snapshot();
    *state.open_root.lock().map_err(poison)? = Some(project.root().to_path_buf());
    *state.project.lock().map_err(poison)? = Some(project);
    Ok(snapshot)
}

#[tauri::command]
fn close_project(state: State<'_, AppState>) -> Result<()> {
    ensure_unlocked(&state)?;
    *state.open_root.lock().map_err(poison)? = None;
    *state.project.lock().map_err(poison)? = None;
    Ok(())
}

#[tauri::command]
fn check_integrity(state: State<'_, AppState>) -> Result<IntegrityReport> {
    with_project(&state, |project| Ok(project.integrity()))
}

#[tauri::command]
fn language_check(state: State<'_, AppState>) -> Result<Vec<LanguageIssueView>> {
    with_project(&state, |project| project.language_check())
}

#[tauri::command]
fn backup_project(state: State<'_, AppState>) -> Result<String> {
    with_project(&state, |project| project.backup())
}

#[tauri::command]
fn list_canon_branches(state: State<'_, AppState>) -> Result<Vec<CanonBranch>> {
    with_project(&state, |project| project.canon_branches())
}

#[tauri::command]
fn create_canon_branch(
    state: State<'_, AppState>,
    name: String,
    parent_id: Option<String>,
) -> Result<CanonBranch> {
    with_project(&state, |project| {
        project.create_canon_branch(&name, parent_id.as_deref())
    })
}

#[tauri::command]
fn set_default_canon_branch(state: State<'_, AppState>, branch_id: String) -> Result<()> {
    with_project(&state, |project| {
        project.set_default_canon_branch(&branch_id)
    })
}

#[tauri::command]
fn read_document(state: State<'_, AppState>, document_id: String) -> Result<Document> {
    with_project(&state, |project| project.read_document(&document_id))
}

#[tauri::command]
fn list_reader_profiles(state: State<'_, AppState>) -> Result<Vec<ReaderProfileView>> {
    with_project(&state, |project| project.reader_profiles())
}

#[tauri::command]
fn create_reader_profile(
    state: State<'_, AppState>,
    name: String,
    canon_branch_id: String,
) -> Result<ReaderProfileView> {
    with_project(&state, |project| {
        project.create_reader_profile(&name, &canon_branch_id)
    })
}

#[tauri::command]
fn set_reader_profile_branch(
    state: State<'_, AppState>,
    profile_id: String,
    canon_branch_id: String,
) -> Result<ReaderProfileView> {
    with_project(&state, |project| {
        project.set_reader_profile_branch(&profile_id, &canon_branch_id)
    })
}

#[tauri::command]
fn delete_reader_profile(state: State<'_, AppState>, profile_id: String) -> Result<()> {
    with_project(&state, |project| project.delete_reader_profile(&profile_id))
}

#[tauri::command]
fn reader_progression(state: State<'_, AppState>, profile_id: String) -> Result<Vec<String>> {
    with_project(&state, |project| project.reader_progression(&profile_id))
}

#[tauri::command]
fn reveal_for_reader(
    state: State<'_, AppState>,
    profile_id: String,
    document_id: String,
) -> Result<()> {
    with_project(&state, |project| {
        project.reveal_for_reader(&profile_id, &document_id)
    })
}

#[tauri::command]
fn reader_bookmarks(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<Vec<ReaderBookmarkView>> {
    with_project(&state, |project| project.reader_bookmarks(&profile_id))
}

#[tauri::command]
fn add_reader_bookmark(
    state: State<'_, AppState>,
    profile_id: String,
    document_id: String,
    label: Option<String>,
) -> Result<ReaderBookmarkView> {
    with_project(&state, |project| {
        project.add_reader_bookmark(&profile_id, &document_id, label.as_deref())
    })
}

#[tauri::command]
fn delete_reader_bookmark(state: State<'_, AppState>, bookmark_id: String) -> Result<()> {
    with_project(&state, |project| {
        project.delete_reader_bookmark(&bookmark_id)
    })
}

#[tauri::command]
fn reader_annotations(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<Vec<ReaderAnnotationView>> {
    with_project(&state, |project| project.reader_annotations(&profile_id))
}

#[tauri::command]
fn add_reader_annotation(
    state: State<'_, AppState>,
    profile_id: String,
    document_id: String,
    quote: Option<String>,
    note: String,
) -> Result<ReaderAnnotationView> {
    with_project(&state, |project| {
        project.add_reader_annotation(&profile_id, &document_id, quote.as_deref(), &note)
    })
}

#[tauri::command]
fn delete_reader_annotation(state: State<'_, AppState>, annotation_id: String) -> Result<()> {
    with_project(&state, |project| {
        project.delete_reader_annotation(&annotation_id)
    })
}

#[tauri::command]
fn reader_export_markdown(state: State<'_, AppState>, profile_id: String) -> Result<String> {
    with_project(&state, |project| {
        project.reader_export_markdown(&profile_id)
    })
}

#[tauri::command]
fn reader_search(
    state: State<'_, AppState>,
    profile_id: String,
    query: String,
    limit: Option<usize>,
) -> Result<ReaderSearchResults> {
    with_project(&state, |project| {
        project.reader_search(&profile_id, &query, limit.unwrap_or(30))
    })
}

#[tauri::command]
fn set_manual_reveal(
    state: State<'_, AppState>,
    profile_id: String,
    subject_type: String,
    subject_id: String,
    revealed: bool,
) -> Result<()> {
    with_project(&state, |project| {
        project.set_manual_reveal(&profile_id, &subject_type, &subject_id, revealed)
    })
}

#[tauri::command]
fn clear_manual_reveal(
    state: State<'_, AppState>,
    profile_id: String,
    subject_type: String,
    subject_id: String,
) -> Result<()> {
    with_project(&state, |project| {
        project.clear_manual_reveal(&profile_id, &subject_type, &subject_id)
    })
}

#[tauri::command]
fn progression_impact_preview(
    state: State<'_, AppState>,
    proposed_order: Vec<String>,
) -> Result<Vec<ProgressionImpactView>> {
    with_project(&state, |project| {
        project.progression_impact_preview(&proposed_order)
    })
}

#[tauri::command]
fn spoiler_report(
    state: State<'_, AppState>,
    profile_id: String,
    limit: Option<usize>,
) -> Result<Vec<SpoilerDecisionView>> {
    with_project(&state, |project| {
        project.spoiler_report(&profile_id, limit.unwrap_or(200))
    })
}

#[tauri::command]
fn spoiler_audit(
    state: State<'_, AppState>,
    profile_id: String,
    limit: Option<usize>,
) -> Result<Vec<SpoilerAuditView>> {
    with_project(&state, |project| {
        project.spoiler_audit(&profile_id, limit.unwrap_or(50))
    })
}

#[tauri::command]
fn advance_reader(state: State<'_, AppState>, profile_id: String) -> Result<Option<String>> {
    with_project(&state, |project| project.advance_reader(&profile_id))
}

#[tauri::command]
fn reset_reader_progress(state: State<'_, AppState>, profile_id: String) -> Result<()> {
    with_project(&state, |project| project.reset_reader_progress(&profile_id))
}

#[tauri::command]
fn reader_view(state: State<'_, AppState>, profile_id: String) -> Result<ReaderView> {
    with_project(&state, |project| project.reader_view(&profile_id))
}

#[tauri::command]
fn relationship_graph(
    state: State<'_, AppState>,
    profile_id: Option<String>,
) -> Result<RelationshipGraphView> {
    with_project(&state, |project| {
        project.relationship_graph(profile_id.as_deref())
    })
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
fn set_document_status(
    state: State<'_, AppState>,
    document_id: String,
    status: Option<String>,
) -> Result<Document> {
    with_project(&state, |project| {
        project.set_document_status(&document_id, status.as_deref())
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

#[tauri::command]
fn list_entity_types(state: State<'_, AppState>) -> Result<Vec<EntityType>> {
    with_project(&state, |project| project.entity_types())
}

#[tauri::command]
fn create_entity_type(state: State<'_, AppState>, input: NewEntityTypeInput) -> Result<EntityType> {
    with_project(&state, |project| project.create_entity_type(&input))
}

#[tauri::command]
fn update_entity_type(
    state: State<'_, AppState>,
    type_id: String,
    input: UpdateEntityTypeInput,
) -> Result<EntityType> {
    with_project(&state, |project| {
        project.update_entity_type(&type_id, &input)
    })
}

#[tauri::command]
fn create_entity_field(
    state: State<'_, AppState>,
    type_id: String,
    input: NewFieldInput,
) -> Result<EntityType> {
    with_project(&state, |project| {
        project.create_entity_field(&type_id, &input)
    })
}

#[tauri::command]
fn update_entity_field(
    state: State<'_, AppState>,
    type_id: String,
    field_id: String,
    input: NewFieldInput,
) -> Result<EntityType> {
    with_project(&state, |project| {
        project.update_entity_field(&type_id, &field_id, &input)
    })
}

#[tauri::command]
fn delete_entity_field(
    state: State<'_, AppState>,
    type_id: String,
    field_id: String,
) -> Result<EntityType> {
    with_project(&state, |project| {
        project.delete_entity_field(&type_id, &field_id)
    })
}

#[tauri::command]
fn list_entities(
    state: State<'_, AppState>,
    type_id: Option<String>,
) -> Result<Vec<EntitySummary>> {
    with_project(&state, |project| project.entities(type_id.as_deref()))
}

#[tauri::command]
fn get_entity(state: State<'_, AppState>, entity_id: String) -> Result<EntityDetail> {
    with_project(&state, |project| project.entity(&entity_id))
}

#[tauri::command]
fn create_entity(state: State<'_, AppState>, input: NewEntityInput) -> Result<EntityDetail> {
    with_project(&state, |project| project.create_entity(&input))
}

#[tauri::command]
fn update_entity(
    state: State<'_, AppState>,
    entity_id: String,
    input: UpdateEntityInput,
) -> Result<EntityDetail> {
    with_project(&state, |project| project.update_entity(&entity_id, &input))
}

#[tauri::command]
fn list_relationships(
    state: State<'_, AppState>,
    entity_id: Option<String>,
) -> Result<Vec<RelationshipView>> {
    with_project(&state, |project| {
        project.relationships(entity_id.as_deref())
    })
}

#[tauri::command]
fn delete_entity(
    state: State<'_, AppState>,
    entity_id: String,
    options: Option<DeleteEntityOptions>,
) -> Result<()> {
    with_project(&state, |project| {
        project.delete_entity_with_options(&entity_id, &options.unwrap_or_default())
    })
}

#[tauri::command]
fn create_relationship(
    state: State<'_, AppState>,
    input: NewRelationshipInput,
) -> Result<RelationshipView> {
    with_project(&state, |project| project.create_relationship(&input))
}

#[tauri::command]
fn update_relationship(
    state: State<'_, AppState>,
    relationship_id: String,
    input: UpdateRelationshipInput,
) -> Result<RelationshipView> {
    with_project(&state, |project| {
        project.update_relationship(&relationship_id, &input)
    })
}

#[tauri::command]
fn delete_relationship(state: State<'_, AppState>, relationship_id: String) -> Result<()> {
    with_project(&state, |project| {
        project.delete_relationship(&relationship_id)
    })
}

#[tauri::command]
fn list_entity_mentions(state: State<'_, AppState>, entity_id: String) -> Result<Vec<MentionView>> {
    with_project(&state, |project| project.mentions(&entity_id))
}

#[tauri::command]
fn set_mention_status(
    state: State<'_, AppState>,
    mention_id: String,
    status: String,
) -> Result<MentionView> {
    with_project(&state, |project| {
        project.set_mention_status(&mention_id, &status)
    })
}

#[tauri::command]
fn search_wiki(
    state: State<'_, AppState>,
    query: String,
    limit: Option<usize>,
) -> Result<WikiSearchResults> {
    with_project(&state, |project| {
        project.search_wiki(&query, limit.unwrap_or(50))
    })
}

#[tauri::command]
fn create_entity_reference(
    state: State<'_, AppState>,
    input: NewEntityReferenceInput,
) -> Result<EntityReferenceView> {
    with_project(&state, |project| project.create_entity_reference(&input))
}

#[tauri::command]
fn list_maps(state: State<'_, AppState>) -> Result<Vec<MapSummary>> {
    with_project(&state, |project| project.maps())
}

#[tauri::command]
fn create_map(state: State<'_, AppState>, input: NewMapInput) -> Result<MapView> {
    with_project(&state, |project| project.create_map(&input))
}

#[tauri::command]
fn get_map(state: State<'_, AppState>, map_id: String) -> Result<MapView> {
    with_project(&state, |project| project.map(&map_id))
}

#[tauri::command]
fn update_map(
    state: State<'_, AppState>,
    map_id: String,
    input: UpdateMapInput,
) -> Result<MapView> {
    with_project(&state, |project| project.update_map(&map_id, &input))
}

#[tauri::command]
fn delete_map(state: State<'_, AppState>, map_id: String) -> Result<()> {
    with_project(&state, |project| project.delete_map(&map_id))
}

#[tauri::command]
fn create_map_marker(
    state: State<'_, AppState>,
    input: NewMapMarkerInput,
) -> Result<MapMarkerView> {
    with_project(&state, |project| project.create_map_marker(&input))
}

#[tauri::command]
fn update_map_marker(
    state: State<'_, AppState>,
    marker_id: String,
    input: UpdateMapMarkerInput,
) -> Result<MapMarkerView> {
    with_project(&state, |project| {
        project.update_map_marker(&marker_id, &input)
    })
}

#[tauri::command]
fn delete_map_marker(state: State<'_, AppState>, marker_id: String) -> Result<()> {
    with_project(&state, |project| project.delete_map_marker(&marker_id))
}

#[tauri::command]
fn set_map_background(
    state: State<'_, AppState>,
    map_id: String,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<MapView> {
    with_project(&state, |project| {
        project.set_map_background(&map_id, &file_name, &bytes)
    })
}

#[tauri::command]
fn map_background(state: State<'_, AppState>, map_id: String) -> Result<(String, Vec<u8>)> {
    with_project(&state, |project| project.map_background(&map_id))
}

#[tauri::command]
fn clear_map_background(state: State<'_, AppState>, map_id: String) -> Result<MapView> {
    with_project(&state, |project| project.clear_map_background(&map_id))
}

#[tauri::command]
fn create_map_layer(
    state: State<'_, AppState>,
    map_id: String,
    title: String,
) -> Result<MapLayerView> {
    with_project(&state, |project| project.create_map_layer(&map_id, &title))
}

#[tauri::command]
fn update_map_layer(
    state: State<'_, AppState>,
    layer_id: String,
    title: Option<String>,
    visible: Option<bool>,
) -> Result<MapLayerView> {
    with_project(&state, |project| {
        project.update_map_layer(&layer_id, title.as_deref(), visible)
    })
}

#[tauri::command]
fn set_map_layer_properties(
    state: State<'_, AppState>,
    layer_id: String,
    opacity: Option<f64>,
    locked: Option<bool>,
) -> Result<MapLayerView> {
    with_project(&state, |project| {
        project.set_map_layer_properties(&layer_id, opacity, locked)
    })
}

#[tauri::command]
fn set_map_layer_appearance(
    state: State<'_, AppState>,
    layer_id: String,
    blend_mode: Option<String>,
    group_name: Option<String>,
) -> Result<MapLayerView> {
    with_project(&state, |project| {
        project.set_map_layer_appearance(&layer_id, blend_mode.as_deref(), group_name.as_deref())
    })
}

#[tauri::command]
fn move_map_layer(
    state: State<'_, AppState>,
    layer_id: String,
    delta: i32,
) -> Result<Vec<MapLayerView>> {
    with_project(&state, |project| project.move_map_layer(&layer_id, delta))
}

#[tauri::command]
fn duplicate_map_layer(state: State<'_, AppState>, layer_id: String) -> Result<MapLayerView> {
    with_project(&state, |project| project.duplicate_map_layer(&layer_id))
}

#[tauri::command]
fn delete_map_layer(state: State<'_, AppState>, layer_id: String) -> Result<()> {
    with_project(&state, |project| project.delete_map_layer(&layer_id))
}

#[tauri::command]
fn create_map_snapshot(
    state: State<'_, AppState>,
    map_id: String,
    title: String,
) -> Result<MapSnapshotSummary> {
    with_project(&state, |project| {
        project.create_map_snapshot(&map_id, &title)
    })
}

#[tauri::command]
fn map_snapshots(state: State<'_, AppState>, map_id: String) -> Result<Vec<MapSnapshotSummary>> {
    with_project(&state, |project| project.map_snapshots(&map_id))
}

#[tauri::command]
fn map_snapshot(state: State<'_, AppState>, snapshot_id: String) -> Result<MapView> {
    with_project(&state, |project| project.map_snapshot(&snapshot_id))
}

#[tauri::command]
fn restore_map_snapshot(state: State<'_, AppState>, snapshot_id: String) -> Result<MapView> {
    with_project(&state, |project| project.restore_map_snapshot(&snapshot_id))
}

#[tauri::command]
fn restore_map_layer_from_snapshot(
    state: State<'_, AppState>,
    snapshot_id: String,
    layer_id: String,
) -> Result<MapView> {
    with_project(&state, |project| {
        project.restore_map_layer_from_snapshot(&snapshot_id, &layer_id)
    })
}

#[tauri::command]
fn delete_map_snapshot(state: State<'_, AppState>, snapshot_id: String) -> Result<()> {
    with_project(&state, |project| project.delete_map_snapshot(&snapshot_id))
}

#[tauri::command]
fn create_map_feature(
    state: State<'_, AppState>,
    input: NewMapFeatureInput,
) -> Result<MapFeatureView> {
    with_project(&state, |project| project.create_map_feature(&input))
}

#[tauri::command]
fn update_map_feature(
    state: State<'_, AppState>,
    feature_id: String,
    input: UpdateMapFeatureInput,
) -> Result<MapFeatureView> {
    with_project(&state, |project| {
        project.update_map_feature(&feature_id, &input)
    })
}

#[tauri::command]
fn delete_map_feature(state: State<'_, AppState>, feature_id: String) -> Result<()> {
    with_project(&state, |project| project.delete_map_feature(&feature_id))
}

#[tauri::command]
fn replace_map_state(
    app: State<'_, AppState>,
    map_id: String,
    map_state: MapView,
) -> Result<MapView> {
    with_project(&app, |project| {
        project.replace_map_state(&map_id, map_state)
    })
}

#[tauri::command]
fn get_backup_policy(state: State<'_, AppState>) -> Result<BackupPolicy> {
    with_project(&state, |project| project.backup_policy())
}

#[tauri::command]
fn set_backup_policy(
    state: State<'_, AppState>,
    interval_minutes: i64,
    retention_days: i64,
) -> Result<BackupPolicy> {
    with_project(&state, |project| {
        project.set_backup_policy(interval_minutes, retention_days)
    })
}

#[tauri::command]
fn set_archive_retention(state: State<'_, AppState>, days: i64) -> Result<BackupPolicy> {
    with_project(&state, |project| project.set_archive_retention(days))
}

#[tauri::command]
fn list_archive_entries(state: State<'_, AppState>) -> Result<Vec<ArchiveEntry>> {
    with_project(&state, |project| project.archive_entries())
}

#[tauri::command]
fn restore_archive_entry(state: State<'_, AppState>, archive_id: String) -> Result<String> {
    with_project(&state, |project| project.restore_archive_entry(&archive_id))
}

#[tauri::command]
fn delete_archive_entry(state: State<'_, AppState>, archive_id: String) -> Result<()> {
    with_project(&state, |project| project.delete_archive_entry(&archive_id))
}

#[tauri::command]
fn list_asset_attributions(state: State<'_, AppState>) -> Result<Vec<AssetAttributionView>> {
    with_project(&state, |project| project.asset_attributions())
}

#[tauri::command]
fn upsert_asset_attribution(
    state: State<'_, AppState>,
    input: AssetAttributionInput,
) -> Result<AssetAttributionView> {
    with_project(&state, |project| project.upsert_asset_attribution(&input))
}

#[tauri::command]
fn delete_asset_attribution(state: State<'_, AppState>, attribution_id: String) -> Result<()> {
    with_project(&state, |project| {
        project.delete_asset_attribution(&attribution_id)
    })
}

#[tauri::command]
fn run_full_backup(state: State<'_, AppState>) -> Result<String> {
    with_project(&state, |project| project.run_full_backup())
}

fn backup_key_path(state: &AppState) -> Result<PathBuf> {
    let store = state.settings.lock().map_err(poison)?;
    Ok(store.path().with_file_name("backup.key"))
}

#[tauri::command]
fn maybe_full_backup(state: State<'_, AppState>) -> Result<Option<String>> {
    let key = local_backup_key(&backup_key_path(&state)?)?;
    with_project(&state, |project| {
        project.maybe_run_full_backup_with_password(Some(&key))
    })
}

#[tauri::command]
fn backup_key(state: State<'_, AppState>) -> Result<String> {
    ensure_unlocked(&state)?;
    local_backup_key(&backup_key_path(&state)?)
}

#[tauri::command]
fn set_scheduled_backup_encryption(
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<BackupPolicy> {
    with_project(&state, |project| {
        project.set_scheduled_backup_encryption(enabled)
    })
}

#[tauri::command]
fn list_full_backups(state: State<'_, AppState>) -> Result<Vec<BackupEntry>> {
    with_project(&state, |project| project.backup_entries())
}

#[tauri::command]
fn preview_full_backup(state: State<'_, AppState>, archive_path: String) -> Result<BackupPreview> {
    with_project(&state, |project| {
        project.preview_full_backup(Path::new(&archive_path))
    })
}

#[tauri::command]
fn restore_full_backup(
    state: State<'_, AppState>,
    archive_path: String,
    destination: String,
) -> Result<String> {
    with_project(&state, |project| {
        project.restore_full_backup(Path::new(&archive_path), Path::new(&destination))
    })
}

#[tauri::command]
fn run_encrypted_full_backup(state: State<'_, AppState>, password: String) -> Result<String> {
    with_project(&state, |project| {
        project.run_full_backup_with_password(Some(&password))
    })
}

#[tauri::command]
fn preview_encrypted_full_backup(
    state: State<'_, AppState>,
    archive_path: String,
    password: String,
) -> Result<BackupPreview> {
    with_project(&state, |project| {
        project.preview_full_backup_with_password(Path::new(&archive_path), Some(&password))
    })
}

#[tauri::command]
fn restore_encrypted_full_backup(
    state: State<'_, AppState>,
    archive_path: String,
    destination: String,
    password: String,
) -> Result<String> {
    with_project(&state, |project| {
        project.restore_full_backup_with_password(
            Path::new(&archive_path),
            Path::new(&destination),
            Some(&password),
        )
    })
}

#[tauri::command]
fn export_portable_package(state: State<'_, AppState>) -> Result<String> {
    with_project(&state, |project| {
        project
            .export_portable_package(None)
            .map(|path| path.to_string_lossy().to_string())
    })
}

#[tauri::command]
fn import_portable_package(
    state: State<'_, AppState>,
    archive_path: String,
    destination: String,
) -> Result<String> {
    ensure_unlocked(&state)?;
    Project::import_portable_package(Path::new(&archive_path), Path::new(&destination))
        .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
fn export_encrypted_portable_package(
    state: State<'_, AppState>,
    password: String,
) -> Result<String> {
    with_project(&state, |project| {
        project
            .export_portable_package_with_password(None, Some(&password))
            .map(|path| path.to_string_lossy().to_string())
    })
}

#[tauri::command]
fn import_encrypted_portable_package(
    state: State<'_, AppState>,
    archive_path: String,
    destination: String,
    password: String,
) -> Result<String> {
    ensure_unlocked(&state)?;
    Project::import_portable_package_with_password(
        Path::new(&archive_path),
        Path::new(&destination),
        Some(&password),
    )
    .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
fn map_continuity(state: State<'_, AppState>) -> Result<Vec<MapContinuityIssue>> {
    with_project(&state, |project| project.map_continuity())
}

#[tauri::command]
fn reader_map(state: State<'_, AppState>, profile_id: String, map_id: String) -> Result<MapView> {
    with_project(&state, |project| project.reader_map(&profile_id, &map_id))
}

#[tauri::command]
fn delete_entity_reference(state: State<'_, AppState>, reference_id: String) -> Result<()> {
    with_project(&state, |project| {
        project.delete_entity_reference(&reference_id)
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncClientStatus {
    paired: bool,
    server: Option<String>,
    device_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncPairView {
    status: SyncClientStatus,
    projects: Vec<RemoteProject>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalSyncProject {
    path: String,
    title: String,
    remote_project_id: String,
    last_synced_at: chrono::DateTime<chrono::Utc>,
    last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncDownloadView {
    path: String,
    manifest: ProjectManifest,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncBatchItem {
    path: String,
    title: String,
    status: Option<String>,
    message: Option<String>,
    error: Option<String>,
    conflict_path: Option<String>,
}

fn sync_error(error: SyncError) -> IstoryaError {
    match error {
        SyncError::Api(api) => IstoryaError::new(format!("sync_{}", api.code), api.message),
        other => IstoryaError::io(other.to_string()),
    }
}

fn sync_status(settings: &AppSettings) -> SyncClientStatus {
    SyncClientStatus {
        paired: settings.sync_server.is_some()
            && settings.sync_ca_pem.is_some()
            && settings.sync_device_token.is_some(),
        server: settings.sync_server.clone(),
        device_name: settings.sync_device_name.clone(),
    }
}

fn sync_client(settings: &AppSettings) -> Result<SyncClient> {
    let server = settings
        .sync_server
        .as_deref()
        .ok_or_else(|| IstoryaError::invalid_input("pair this device with the desktop first"))?;
    let ca = settings
        .sync_ca_pem
        .as_deref()
        .ok_or_else(|| IstoryaError::invalid_input("the sync certificate is missing"))?;
    let token = settings
        .sync_device_token
        .as_deref()
        .ok_or_else(|| IstoryaError::invalid_input("the device token is missing"))?;
    SyncClient::new(server, ca, token).map_err(sync_error)
}

#[tauri::command]
fn sync_client_status(state: State<'_, AppState>) -> Result<SyncClientStatus> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.load()?;
    Ok(sync_status(&settings))
}

#[tauri::command]
async fn sync_pair(
    state: State<'_, AppState>,
    payload: String,
    device_name: String,
) -> Result<SyncPairView> {
    ensure_unlocked(&state)?;
    let offer: PairingOffer = serde_json::from_str(&payload).map_err(|error| {
        IstoryaError::invalid_input(format!("pairing payload is not valid: {error}"))
    })?;
    let existing = state.settings.lock().map_err(poison)?.load()?;
    let device_id = existing
        .sync_device_id
        .clone()
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let name = if device_name.trim().is_empty() {
        existing
            .sync_device_name
            .clone()
            .unwrap_or_else(|| "Android device".into())
    } else {
        device_name.trim().to_string()
    };
    let response = pair_device(&offer, &device_id, &name)
        .await
        .map_err(sync_error)?;
    let server = server_url(&offer);
    let settings =
        state
            .settings
            .lock()
            .map_err(poison)?
            .update(istorya_core::settings::SettingsPatch {
                sync_server: Some(Some(server)),
                sync_ca_pem: Some(Some(offer.ca_pem)),
                sync_device_token: Some(Some(response.device_token)),
                sync_device_id: Some(Some(device_id)),
                sync_device_name: Some(Some(name)),
                ..Default::default()
            })?;
    Ok(SyncPairView {
        status: sync_status(&settings),
        projects: response.projects,
    })
}

#[tauri::command]
fn sync_unpair(state: State<'_, AppState>) -> Result<SyncClientStatus> {
    ensure_unlocked(&state)?;
    let settings =
        state
            .settings
            .lock()
            .map_err(poison)?
            .update(istorya_core::settings::SettingsPatch {
                sync_server: Some(None),
                sync_ca_pem: Some(None),
                sync_device_token: Some(None),
                sync_device_id: Some(None),
                sync_device_name: Some(None),
                ..Default::default()
            })?;
    Ok(sync_status(&settings))
}

#[tauri::command]
fn sync_local_projects(state: State<'_, AppState>) -> Result<Vec<LocalSyncProject>> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.load()?;
    let root = PathBuf::from(&settings.project_root);
    let mut projects = Vec::new();
    for summary in scan_projects(&root) {
        let path = PathBuf::from(&summary.path);
        if let Some(sync) = read_sync_state(&path)? {
            projects.push(LocalSyncProject {
                path: summary.path,
                title: summary.title,
                remote_project_id: sync.remote_project_id,
                last_synced_at: sync.last_synced_at,
                last_error: sync.last_error,
            });
        }
    }
    Ok(projects)
}

#[tauri::command]
async fn sync_remote_projects(state: State<'_, AppState>) -> Result<Vec<RemoteProject>> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.load()?;
    let client = sync_client(&settings)?;
    client.projects().await.map_err(sync_error)
}

#[tauri::command]
async fn sync_download_project(
    state: State<'_, AppState>,
    remote_id: String,
) -> Result<SyncDownloadView> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.load()?;
    let client = sync_client(&settings)?;
    let root = PathBuf::from(&settings.project_root);
    let (path, manifest) = download_sync_project(
        &client,
        settings.sync_server.as_deref().unwrap_or_default(),
        &remote_id,
        &root,
    )
    .await
    .map_err(sync_error)?;
    let _project = Project::open(&path)?;
    Ok(SyncDownloadView {
        path: path.to_string_lossy().into_owned(),
        manifest,
    })
}

#[tauri::command]
async fn sync_link_project(
    state: State<'_, AppState>,
    path: String,
    remote_id: String,
    direction: String,
) -> Result<SyncOutcome> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.load()?;
    let client = sync_client(&settings)?;
    let open = state.open_root.lock().map_err(poison)?.clone();
    link_project(
        &client,
        settings.sync_server.as_deref().unwrap_or_default(),
        Path::new(&path),
        &remote_id,
        &direction,
        open.as_deref(),
    )
    .await
    .map_err(sync_error)
}

fn same_project_path(left: &Path, right: &Path) -> bool {
    std::fs::canonicalize(left).unwrap_or_else(|_| left.to_path_buf())
        == std::fs::canonicalize(right).unwrap_or_else(|_| right.to_path_buf())
}

#[tauri::command]
fn sync_conflicts(state: State<'_, AppState>) -> Result<Vec<ConflictSummary>> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.load()?;
    list_conflicts(Path::new(&settings.project_root)).map_err(sync_error)
}

#[tauri::command]
fn sync_conflict_review(state: State<'_, AppState>, path: String) -> Result<ConflictReviewView> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.load()?;
    review_conflict(Path::new(&settings.project_root), Path::new(&path)).map_err(sync_error)
}

#[tauri::command]
fn sync_resolve_conflict(
    state: State<'_, AppState>,
    path: String,
    documents: Vec<ConflictResolutionInput>,
    remove_copy: bool,
) -> Result<ConflictResolutionReport> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.load()?;
    let open = state.open_root.lock().map_err(poison)?.clone();
    if let Some(open) = open {
        if same_project_path(&open, Path::new(&path)) {
            return Err(IstoryaError::invalid_input(
                "close the project before resolving its conflict",
            ));
        }
    }
    resolve_conflict(
        Path::new(&settings.project_root),
        Path::new(&path),
        documents,
        remove_copy,
    )
    .map_err(sync_error)
}

#[tauri::command]
async fn sync_project(state: State<'_, AppState>, path: String) -> Result<SyncOutcome> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.load()?;
    let client = sync_client(&settings)?;
    let open = state.open_root.lock().map_err(poison)?.clone();
    run_sync_project(
        &client,
        settings.sync_server.as_deref().unwrap_or_default(),
        Path::new(&path),
        open.as_deref(),
    )
    .await
    .map_err(sync_error)
}

#[tauri::command]
async fn sync_all(state: State<'_, AppState>) -> Result<Vec<SyncBatchItem>> {
    ensure_unlocked(&state)?;
    let settings = state.settings.lock().map_err(poison)?.load()?;
    if settings.sync_server.is_none()
        || settings.sync_ca_pem.is_none()
        || settings.sync_device_token.is_none()
    {
        return Ok(Vec::new());
    }
    let client = sync_client(&settings)?;
    let server = settings.sync_server.as_deref().unwrap_or_default();
    let root = PathBuf::from(&settings.project_root);
    let open = state.open_root.lock().map_err(poison)?.clone();
    let outcomes = sync_all_projects(&client, server, &root, open.as_deref())
        .await
        .map_err(sync_error)?;
    Ok(outcomes
        .into_iter()
        .map(|item| match item.result {
            Ok(outcome) => SyncBatchItem {
                path: item.path.to_string_lossy().into_owned(),
                title: item.title,
                status: Some(outcome.status.as_str().to_string()),
                message: Some(outcome.message),
                error: None,
                conflict_path: outcome.conflict_path,
            },
            Err(error) => SyncBatchItem {
                path: item.path.to_string_lossy().into_owned(),
                title: item.title,
                status: None,
                message: None,
                error: Some(error.to_string()),
                conflict_path: None,
            },
        })
        .collect())
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn sync_host_status(state: State<'_, AppState>, host: State<'_, SyncHost>) -> Result<HostStatus> {
    ensure_unlocked(&state)?;
    Ok(host.status())
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn sync_start_pairing(
    state: State<'_, AppState>,
    host: State<'_, SyncHost>,
    host_override: Option<String>,
) -> Result<PairingOffer> {
    ensure_unlocked(&state)?;
    host.start_pairing(host_override).map_err(sync_error)
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn sync_set_shared_projects(
    state: State<'_, AppState>,
    host: State<'_, SyncHost>,
    project_ids: Vec<String>,
) -> Result<HostStatus> {
    ensure_unlocked(&state)?;
    host.set_shared_projects(project_ids).map_err(sync_error)?;
    Ok(host.status())
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn sync_revoke_device(
    state: State<'_, AppState>,
    host: State<'_, SyncHost>,
    device_id: String,
) -> Result<HostStatus> {
    ensure_unlocked(&state)?;
    host.revoke_device(&device_id).map_err(sync_error)?;
    Ok(host.status())
}

#[cfg(target_os = "android")]
#[tauri::command]
fn sync_host_status() -> Result<HostStatus> {
    Err(IstoryaError::invalid_input("the sync host runs on desktop"))
}

#[cfg(target_os = "android")]
#[tauri::command]
fn sync_start_pairing(_host_override: Option<String>) -> Result<PairingOffer> {
    Err(IstoryaError::invalid_input("the sync host runs on desktop"))
}

#[cfg(target_os = "android")]
#[tauri::command]
fn sync_set_shared_projects(_project_ids: Vec<String>) -> Result<HostStatus> {
    Err(IstoryaError::invalid_input("the sync host runs on desktop"))
}

#[cfg(target_os = "android")]
#[tauri::command]
fn sync_revoke_device(_device_id: String) -> Result<HostStatus> {
    Err(IstoryaError::invalid_input("the sync host runs on desktop"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    let builder = tauri::Builder::default();
    #[cfg(any(target_os = "android", target_os = "ios"))]
    let builder = builder.plugin(tauri_plugin_barcode_scanner::init());
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    builder
        .setup(|app| {
            use tauri::Manager;
            #[cfg(target_os = "android")]
            {
                let config_dir = app.path().app_config_dir()?;
                let data_dir = app.path().app_data_dir()?;
                let projects = data_dir.join("projects");
                let cache = app.path().app_cache_dir()?;
                std::fs::create_dir_all(&cache)?;
                let _ = tempfile::env::override_temp_dir(&cache);
                app.manage(AppState::with_paths(
                    config_dir.join("settings.json"),
                    Some(&projects),
                ));
            }
            #[cfg(not(target_os = "android"))]
            {
                let state = AppState::new();
                let project_root = state.settings.lock().map_err(poison)?.load()?.project_root;
                let open_root = state.open_root.clone();
                app.manage(state);
                let config_dir = app.path().app_config_dir()?.join("sync-host");
                let host = SyncHost::start(config_dir, PathBuf::from(project_root), open_root)?;
                app.manage(host);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            updater_check,
            updater_install,
            app_lock_status,
            set_app_lock_password,
            verify_app_lock_password,
            clear_app_lock_password,
            lock_app,
            ai_status,
            ai_evaluate,
            ai_context,
            ai_enqueue_job,
            ai_permissions,
            ai_set_permission,
            ai_jobs,
            ai_cancel_job,
            ai_retry_job,
            ai_process_jobs,
            ai_start_jobs,
            ai_index_status,
            ai_reindex,
            ai_context_profiles,
            ai_save_context_profile,
            ai_run_assistant,
            ai_run_check,
            ai_run_language_check,
            ai_detect_runtimes,
            ai_list_runtimes,
            ai_add_runtime,
            ai_refresh_runtime,
            ai_register_model,
            ai_assignments,
            ai_set_assignment,
            ai_findings,
            ai_create_finding,
            ai_set_finding_status,
            ai_schedule,
            ai_set_schedule,
            ai_assistants,
            list_projects,
            create_project,
            open_project,
            close_project,
            check_integrity,
            language_check,
            backup_project,
            list_canon_branches,
            create_canon_branch,
            set_default_canon_branch,
            read_document,
            search_project,
            save_document,
            set_document_status,
            checkpoint_document,
            list_reader_profiles,
            create_reader_profile,
            set_reader_profile_branch,
            delete_reader_profile,
            reader_progression,
            reveal_for_reader,
            set_manual_reveal,
            clear_manual_reveal,
            spoiler_report,
            progression_impact_preview,
            spoiler_audit,
            advance_reader,
            reset_reader_progress,
            reader_view,
            relationship_graph,
            reader_bookmarks,
            add_reader_bookmark,
            delete_reader_bookmark,
            reader_annotations,
            add_reader_annotation,
            delete_reader_annotation,
            reader_export_markdown,
            reader_search,
            list_recovery,
            discard_recovery,
            restore_recovery,
            list_versions,
            read_version,
            restore_version,
            create_book,
            create_chapter,
            create_scene,
            list_entity_types,
            create_entity_type,
            update_entity_type,
            create_entity_field,
            update_entity_field,
            delete_entity_field,
            list_entities,
            get_entity,
            create_entity,
            update_entity,
            delete_entity,
            list_relationships,
            create_relationship,
            update_relationship,
            delete_relationship,
            list_entity_mentions,
            set_mention_status,
            search_wiki,
            create_entity_reference,
            delete_entity_reference,
            list_maps,
            create_map,
            get_map,
            update_map,
            delete_map,
            create_map_marker,
            update_map_marker,
            delete_map_marker,
            reader_map,
            set_map_background,
            map_background,
            clear_map_background,
            create_map_layer,
            update_map_layer,
            set_map_layer_properties,
            set_map_layer_appearance,
            move_map_layer,
            duplicate_map_layer,
            delete_map_layer,
            create_map_snapshot,
            map_snapshots,
            map_snapshot,
            restore_map_snapshot,
            restore_map_layer_from_snapshot,
            delete_map_snapshot,
            create_map_feature,
            update_map_feature,
            delete_map_feature,
            map_continuity,
            replace_map_state,
            export_portable_package,
            import_portable_package,
            export_encrypted_portable_package,
            import_encrypted_portable_package,
            get_backup_policy,
            set_backup_policy,
            run_full_backup,
            maybe_full_backup,
            backup_key,
            set_scheduled_backup_encryption,
            list_asset_attributions,
            upsert_asset_attribution,
            delete_asset_attribution,
            list_full_backups,
            preview_full_backup,
            restore_full_backup,
            run_encrypted_full_backup,
            preview_encrypted_full_backup,
            restore_encrypted_full_backup,
            set_archive_retention,
            list_archive_entries,
            restore_archive_entry,
            delete_archive_entry,
            sync_client_status,
            sync_pair,
            sync_unpair,
            sync_local_projects,
            sync_remote_projects,
            sync_download_project,
            sync_link_project,
            sync_project,
            sync_all,
            sync_conflicts,
            sync_conflict_review,
            sync_resolve_conflict,
            sync_host_status,
            sync_start_pairing,
            sync_set_shared_projects,
            sync_revoke_device,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Istorya");
}
