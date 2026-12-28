use crate::error::{Result, SyncError};
use crate::protocol::{
    ApiError, HostStatus, PAIRING_VERSION, PairRequest, PairResponse, PairedDevice,
    PairedDeviceView, PairingOffer, PushResponse, RemoteProject,
};
use axum::body::Body;
use axum::extract::{DefaultBodyLimit, Path as AxumPath, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use chrono::{Duration, Utc};
use http_body_util::BodyExt;
use istorya_core::project::Project;
use istorya_core::sync::{
    ProjectManifest, export_bundle, import_bundle, manifest_for_root, replace_with_bundle,
};
use rand::RngCore;
use rcgen::{
    BasicConstraints, CertificateParams, DnType, ExtendedKeyUsagePurpose, IsCa, Issuer, KeyPair,
    KeyUsagePurpose,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, TcpListener};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration as StdDuration;
use tokio::io::AsyncWriteExt;
use uuid::Uuid;

fn share_all_default() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HostFile {
    #[serde(default = "share_all_default")]
    share_all: bool,
    #[serde(default)]
    port: u16,
    devices: Vec<PairedDevice>,
    shared_projects: Vec<String>,
}

impl Default for HostFile {
    fn default() -> Self {
        Self {
            share_all: true,
            port: 0,
            devices: Vec::new(),
            shared_projects: Vec::new(),
        }
    }
}

struct PairingSession {
    token: String,
    expires_at: chrono::DateTime<Utc>,
}

struct HostState {
    config_dir: PathBuf,
    projects_root: PathBuf,
    open_project: Arc<Mutex<Option<PathBuf>>>,
    host: String,
    port: u16,
    ca_pem: String,
    fingerprint: String,
    host_name: String,
    devices: Mutex<Vec<PairedDevice>>,
    share_all: Mutex<bool>,
    shared: Mutex<Vec<String>>,
    pairing: Mutex<Option<PairingSession>>,
    sync_lock: tokio::sync::Mutex<()>,
}

#[derive(Clone)]
pub struct SyncHost {
    state: Arc<HostState>,
}

fn random_token() -> String {
    let mut bytes = [0_u8; 32];
    rand::rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}

fn token_matches(expected: &str, provided: &str) -> bool {
    let expected = Sha256::digest(expected.as_bytes());
    let provided = Sha256::digest(provided.as_bytes());
    let mut difference = 0_u8;
    for (left, right) in expected.iter().zip(provided.iter()) {
        difference |= *left ^ *right;
    }
    difference == 0
}

const VIRTUAL_INTERFACE_MARKERS: &[&str] = &[
    "vpn",
    "radmin",
    "zerotier",
    "tailscale",
    "wireguard",
    "wsl",
    "vethernet",
    "hyper-v",
    "hyperv",
    "docker",
    "vmware",
    "vmnet",
    "vbox",
    "virtualbox",
    "virtual",
    "loopback",
    "hamachi",
    "openvpn",
    "nordlynx",
    "proton",
    "mullvad",
    "tunnel",
    "clash",
    "sing-box",
    "outline",
    "bridge",
];

const VIRTUAL_INTERFACE_PREFIXES: &[&str] = &[
    "tun", "tap", "utun", "wg", "zt", "veth", "br-", "virbr", "awdl", "llw",
];

fn interface_score(name: &str, ip: Ipv4Addr) -> Option<u8> {
    if ip.is_loopback() || ip.is_link_local() || ip.is_unspecified() || ip.is_multicast() {
        return None;
    }
    let lower = name.to_ascii_lowercase();
    let virtual_adapter = VIRTUAL_INTERFACE_MARKERS
        .iter()
        .any(|marker| lower.contains(marker))
        || VIRTUAL_INTERFACE_PREFIXES
            .iter()
            .any(|prefix| lower.starts_with(prefix));
    let wifi = lower.contains("wi-fi")
        || lower.contains("wifi")
        || lower.contains("wlan")
        || lower.starts_with("wl")
        || lower.contains("无线");
    let ethernet = lower.contains("ethernet")
        || lower.starts_with("eth")
        || lower.starts_with("en")
        || lower.contains("以太");
    let mut score = if virtual_adapter {
        50
    } else if wifi {
        0
    } else if ethernet {
        5
    } else {
        10
    };
    if !ip.is_private() {
        score += 20;
    }
    Some(score)
}

fn choose_host_address(interfaces: &[(String, IpAddr)]) -> Option<IpAddr> {
    interfaces
        .iter()
        .filter_map(|(name, ip)| match ip {
            IpAddr::V4(address) => interface_score(name, *address).map(|score| (score, *ip)),
            IpAddr::V6(_) => None,
        })
        .min_by_key(|(score, _)| *score)
        .map(|(_, ip)| ip)
}

fn host_sans(interfaces: &[(String, IpAddr)], host: &str) -> Vec<String> {
    let mut sans = vec![
        host.to_string(),
        "127.0.0.1".to_string(),
        "localhost".to_string(),
    ];
    for (_, ip) in interfaces {
        if let IpAddr::V4(address) = ip {
            if !address.is_loopback()
                && !address.is_link_local()
                && !address.is_unspecified()
                && !address.is_multicast()
            {
                sans.push(address.to_string());
            }
        }
    }
    sans.sort();
    sans.dedup();
    sans
}

fn save_file(state: &HostState) -> Result<()> {
    let file = HostFile {
        share_all: *state
            .share_all
            .lock()
            .map_err(|_| SyncError::Protocol("share setting lock poisoned".into()))?,
        port: state.port,
        devices: state
            .devices
            .lock()
            .map_err(|_| SyncError::Protocol("device store lock poisoned".into()))?
            .clone(),
        shared_projects: state
            .shared
            .lock()
            .map_err(|_| SyncError::Protocol("shared project lock poisoned".into()))?
            .clone(),
    };
    std::fs::create_dir_all(&state.config_dir)?;
    let text = serde_json::to_string_pretty(&file)?;
    let path = state.config_dir.join("sync-host.json");
    let temporary = path.with_extension("json.tmp");
    std::fs::write(&temporary, format!("{text}\n"))?;
    std::fs::rename(temporary, &path)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    }
    Ok(())
}

fn load_file(config_dir: &Path) -> HostFile {
    let path = config_dir.join("sync-host.json");
    let Ok(text) = std::fs::read_to_string(path) else {
        return HostFile::default();
    };
    serde_json::from_str(&text).unwrap_or_default()
}

fn project_ids_in_root(root: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(root) else {
        return Vec::new();
    };
    let mut ids = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if entry.file_name().to_string_lossy().starts_with('.')
            || !path.join(istorya_core::project::MANIFEST_FILE).is_file()
        {
            continue;
        }
        if let Ok(project) = Project::open(&path) {
            ids.push(project.manifest().project_id.to_string());
        }
    }
    ids.sort();
    ids.dedup();
    ids
}

fn share_all(state: &HostState) -> bool {
    state.share_all.lock().map(|value| *value).unwrap_or(true)
}

fn project_is_shared(state: &HostState, project_id: &str) -> bool {
    if share_all(state) {
        return true;
    }
    state
        .shared
        .lock()
        .map(|ids| ids.iter().any(|id| id == project_id))
        .unwrap_or(false)
}

fn ensure_ca(config_dir: &Path) -> Result<(String, Issuer<'static, KeyPair>)> {
    let ca_path = config_dir.join("sync-ca.pem");
    let key_path = config_dir.join("sync-ca-key.pem");
    if ca_path.is_file() && key_path.is_file() {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&key_path, std::fs::Permissions::from_mode(0o600))?;
        }
        let pem = std::fs::read_to_string(&ca_path)?;
        let key_pem = std::fs::read_to_string(&key_path)?;
        let key = KeyPair::from_pem(&key_pem)
            .map_err(|error| SyncError::Protocol(format!("cannot load sync CA key: {error}")))?;
        let issuer = Issuer::from_ca_cert_pem(&pem, key)
            .map_err(|error| SyncError::Protocol(format!("cannot load sync CA: {error}")))?;
        return Ok((pem, issuer));
    }

    std::fs::create_dir_all(config_dir)?;
    let mut params = CertificateParams::new(Vec::<String>::new())
        .map_err(|error| SyncError::Protocol(error.to_string()))?;
    params.is_ca = IsCa::Ca(BasicConstraints::Unconstrained);
    params
        .distinguished_name
        .push(DnType::CommonName, "Istorya Sync CA");
    params.key_usages = vec![
        KeyUsagePurpose::DigitalSignature,
        KeyUsagePurpose::KeyCertSign,
        KeyUsagePurpose::CrlSign,
    ];
    let key = KeyPair::generate()
        .map_err(|error| SyncError::Protocol(format!("cannot generate sync CA key: {error}")))?;
    let certificate = params
        .self_signed(&key)
        .map_err(|error| SyncError::Protocol(format!("cannot generate sync CA: {error}")))?;
    let pem = certificate.pem();
    std::fs::write(&ca_path, &pem)?;
    std::fs::write(&key_path, key.serialize_pem())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&key_path, std::fs::Permissions::from_mode(0o600))?;
    }
    let issuer = Issuer::new(params, key);
    Ok((pem, issuer))
}

fn leaf_certificate(
    issuer: &Issuer<'static, KeyPair>,
    host: &str,
    sans: &[String],
) -> Result<(String, String)> {
    let names = if sans.is_empty() {
        vec![host.to_string()]
    } else {
        sans.to_vec()
    };
    let mut params =
        CertificateParams::new(names).map_err(|error| SyncError::Protocol(error.to_string()))?;
    params.is_ca = IsCa::NoCa;
    params.distinguished_name.push(DnType::CommonName, host);
    params
        .extended_key_usages
        .push(ExtendedKeyUsagePurpose::ServerAuth);
    params.key_usages.push(KeyUsagePurpose::DigitalSignature);
    let key = KeyPair::generate().map_err(|error| {
        SyncError::Protocol(format!("cannot generate sync certificate key: {error}"))
    })?;
    let certificate = params
        .signed_by(&key, issuer)
        .map_err(|error| SyncError::Protocol(format!("cannot sign sync certificate: {error}")))?;
    Ok((certificate.pem(), key.serialize_pem()))
}

fn auth(state: &HostState, headers: &HeaderMap) -> std::result::Result<PairedDevice, ApiError> {
    let value = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .ok_or_else(|| ApiError::new("unauthorized", "missing device token"))?;
    let devices = state
        .devices
        .lock()
        .map_err(|_| ApiError::new("unavailable", "device store lock poisoned"))?;
    devices
        .iter()
        .find(|device| token_matches(&device.token, value))
        .cloned()
        .ok_or_else(|| ApiError::new("unauthorized", "device token is not paired"))
}

fn api_error(status: StatusCode, code: &str, message: impl Into<String>) -> Response {
    (status, Json(ApiError::new(code, message))).into_response()
}

fn find_project(state: &HostState, project_id: &str) -> std::result::Result<PathBuf, ApiError> {
    if !project_is_shared(state, project_id) {
        return Err(ApiError::new("not_shared", "project is not shared"));
    }
    let entries = std::fs::read_dir(&state.projects_root)
        .map_err(|error| ApiError::new("io", error.to_string()))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if entry.file_name().to_string_lossy().starts_with('.')
            || !path.join(istorya_core::project::MANIFEST_FILE).is_file()
        {
            continue;
        }
        let Ok(project) = Project::open(&path) else {
            continue;
        };
        if project.manifest().project_id.to_string() == project_id {
            return Ok(path);
        }
    }
    Err(ApiError::new("not_found", "project was not found"))
}

fn shared_projects(state: &HostState) -> Vec<RemoteProject> {
    let all = share_all(state);
    let shared = state
        .shared
        .lock()
        .map(|ids| ids.clone())
        .unwrap_or_default();
    let mut projects = Vec::new();
    let Ok(entries) = std::fs::read_dir(&state.projects_root) else {
        return projects;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if entry.file_name().to_string_lossy().starts_with('.')
            || !path.join(istorya_core::project::MANIFEST_FILE).is_file()
        {
            continue;
        }
        let Ok(project) = Project::open(&path) else {
            continue;
        };
        let id = project.manifest().project_id.to_string();
        if !all && !shared.iter().any(|shared_id| shared_id == &id) {
            continue;
        }
        if let Ok(manifest) = istorya_core::sync::project_manifest(&project) {
            projects.push(manifest.into());
        }
    }
    projects.sort_by(|left, right| left.title.cmp(&right.title));
    projects
}

async fn pair(State(state): State<Arc<HostState>>, Json(request): Json<PairRequest>) -> Response {
    let session = {
        let mut pairing = match state.pairing.lock() {
            Ok(pairing) => pairing,
            Err(_) => {
                return api_error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "unavailable",
                    "pairing lock poisoned",
                );
            }
        };
        let Some(session) = pairing.as_ref() else {
            return api_error(
                StatusCode::GONE,
                "pairing_closed",
                "no pairing session is open",
            );
        };
        if session.expires_at < Utc::now() {
            *pairing = None;
            return api_error(
                StatusCode::GONE,
                "pairing_expired",
                "pairing session expired",
            );
        }
        if !token_matches(&session.token, &request.token) {
            return api_error(
                StatusCode::FORBIDDEN,
                "pairing_token",
                "wrong pairing token",
            );
        }
        pairing.take()
    };
    let _ = session;
    let device = PairedDevice {
        id: request.device_id,
        name: request.device_name,
        token: random_token(),
        paired_at: Utc::now(),
    };
    let response = PairResponse {
        device_token: device.token.clone(),
        host_name: state.host_name.clone(),
        projects: shared_projects(&state),
    };
    {
        let mut devices = match state.devices.lock() {
            Ok(devices) => devices,
            Err(_) => {
                return api_error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "unavailable",
                    "device lock poisoned",
                );
            }
        };
        devices.retain(|existing| existing.id != device.id);
        devices.push(device);
    }
    if let Err(error) = save_file(&state) {
        return api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error.to_string());
    }
    Json(response).into_response()
}

async fn projects(State(state): State<Arc<HostState>>, headers: HeaderMap) -> Response {
    if let Err(error) = auth(&state, &headers) {
        return (StatusCode::UNAUTHORIZED, Json(error)).into_response();
    }
    Json(shared_projects(&state)).into_response()
}

async fn manifest(
    State(state): State<Arc<HostState>>,
    headers: HeaderMap,
    AxumPath(project_id): AxumPath<String>,
) -> Response {
    if let Err(error) = auth(&state, &headers) {
        return (StatusCode::UNAUTHORIZED, Json(error)).into_response();
    }
    let path = match find_project(&state, &project_id) {
        Ok(path) => path,
        Err(error) => return (StatusCode::NOT_FOUND, Json(error)).into_response(),
    };
    match manifest_for_root(&path) {
        Ok(manifest) => Json(manifest).into_response(),
        Err(error) => api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error.to_string()),
    }
}

async fn bundle(
    State(state): State<Arc<HostState>>,
    headers: HeaderMap,
    AxumPath(project_id): AxumPath<String>,
) -> Response {
    if let Err(error) = auth(&state, &headers) {
        return (StatusCode::UNAUTHORIZED, Json(error)).into_response();
    }
    let path = match find_project(&state, &project_id) {
        Ok(path) => path,
        Err(error) => return (StatusCode::NOT_FOUND, Json(error)).into_response(),
    };
    let result = tokio::task::spawn_blocking(move || -> std::result::Result<Vec<u8>, String> {
        let project = Project::open(&path).map_err(|error| error.to_string())?;
        let directory = tempfile::tempdir().map_err(|error| error.to_string())?;
        let archive = directory.path().join("project.istorya.zip");
        export_bundle(&project, &archive).map_err(|error| error.to_string())?;
        std::fs::read(&archive).map_err(|error| error.to_string())
    })
    .await;
    match result {
        Ok(Ok(bytes)) => (
            [(axum::http::header::CONTENT_TYPE, "application/zip")],
            bytes,
        )
            .into_response(),
        Ok(Err(error)) => api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error),
        Err(error) => api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error.to_string()),
    }
}

const MAX_SYNC_BODY_BYTES: usize = 512 * 1024 * 1024;

enum BodyWriteError {
    TooLarge,
    Read(String),
    Io(String),
}

async fn stream_body_to_file(
    mut body: Body,
    path: &Path,
) -> std::result::Result<u64, BodyWriteError> {
    let file = tokio::fs::File::create(path)
        .await
        .map_err(|error| BodyWriteError::Io(error.to_string()))?;
    let mut writer = tokio::io::BufWriter::new(file);
    let mut total = 0usize;
    while let Some(frame) = body.frame().await {
        let frame = frame.map_err(|error| BodyWriteError::Read(error.to_string()))?;
        let Ok(data) = frame.into_data() else {
            continue;
        };
        total = total.saturating_add(data.len());
        if total > MAX_SYNC_BODY_BYTES {
            return Err(BodyWriteError::TooLarge);
        }
        writer
            .write_all(&data)
            .await
            .map_err(|error| BodyWriteError::Io(error.to_string()))?;
    }
    writer
        .flush()
        .await
        .map_err(|error| BodyWriteError::Io(error.to_string()))?;
    Ok(total as u64)
}

fn body_write_error(error: BodyWriteError) -> Response {
    match error {
        BodyWriteError::TooLarge => api_error(
            StatusCode::PAYLOAD_TOO_LARGE,
            "limit",
            "project bundle exceeds the 512 MiB sync limit",
        ),
        BodyWriteError::Read(message) | BodyWriteError::Io(message) => {
            api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", message)
        }
    }
}

async fn push(
    State(state): State<Arc<HostState>>,
    headers: HeaderMap,
    AxumPath(project_id): AxumPath<String>,
    Query(query): Query<HashMap<String, String>>,
    body: Body,
) -> Response {
    let device = match auth(&state, &headers) {
        Ok(device) => device,
        Err(error) => return (StatusCode::UNAUTHORIZED, Json(error)).into_response(),
    };
    let path = match find_project(&state, &project_id) {
        Ok(path) => path,
        Err(error) => return (StatusCode::NOT_FOUND, Json(error)).into_response(),
    };
    if let Some(open) = state.open_project.lock().ok().and_then(|open| open.clone())
        && open == path
    {
        return api_error(
            StatusCode::CONFLICT,
            "project_open",
            "close this project on the desktop before syncing",
        );
    }
    let directory = match tempfile::tempdir() {
        Ok(directory) => directory,
        Err(error) => return api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error.to_string()),
    };
    let archive = directory.path().join("project.istorya.zip");
    if let Err(error) = stream_body_to_file(body, &archive).await {
        return body_write_error(error);
    }
    let _guard = state.sync_lock.lock().await;
    let current = match manifest_for_root(&path) {
        Ok(manifest) => manifest,
        Err(error) => return api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error.to_string()),
    };
    let base = query.get("base_revision").map(String::as_str).unwrap_or("");
    if base != current.revision {
        let mut error = ApiError::new("conflict", "desktop project changed");
        error.manifest = Some(Box::new(current));
        return (StatusCode::CONFLICT, Json(error)).into_response();
    }
    let project_path = path.clone();
    let archive_path = archive.clone();
    let result =
        tokio::task::spawn_blocking(move || replace_with_bundle(&project_path, &archive_path))
            .await;
    let replaced = match result {
        Ok(Ok(replaced)) => replaced,
        Ok(Err(error)) => return api_error(StatusCode::BAD_REQUEST, "import", error.to_string()),
        Err(error) => return api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error.to_string()),
    };
    let _ = device;
    match manifest_for_root(&path) {
        Ok(manifest) => Json(PushResponse {
            manifest,
            backup: replaced.backup,
        })
        .into_response(),
        Err(error) => api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error.to_string()),
    }
}

fn project_folder_name(title: &str) -> String {
    let mut name = String::new();
    let mut dash = false;
    for character in title.chars() {
        if character.is_ascii_alphanumeric() {
            name.push(character);
            dash = false;
        } else if !dash && !name.is_empty() {
            name.push('-');
            dash = true;
        }
    }
    let name = name.trim_matches('-');
    if name.is_empty() {
        "Project".into()
    } else {
        name.to_string()
    }
}

async fn import_project(
    State(state): State<Arc<HostState>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
    body: Body,
) -> Response {
    if let Err(error) = auth(&state, &headers) {
        return (StatusCode::UNAUTHORIZED, Json(error)).into_response();
    }
    let Some(expected_id) = query
        .get("project_id")
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
        .map(str::to_string)
    else {
        return api_error(
            StatusCode::BAD_REQUEST,
            "invalid_input",
            "project_id is required",
        );
    };
    let directory = match tempfile::tempdir() {
        Ok(directory) => directory,
        Err(error) => return api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error.to_string()),
    };
    let archive = directory.path().join("project.istorya.zip");
    let received = match stream_body_to_file(body, &archive).await {
        Ok(received) => received,
        Err(error) => return body_write_error(error),
    };
    if received == 0 {
        return api_error(
            StatusCode::BAD_REQUEST,
            "invalid_input",
            "project bundle is empty",
        );
    }
    let _guard = state.sync_lock.lock().await;
    if project_ids_in_root(&state.projects_root)
        .iter()
        .any(|id| id == &expected_id)
    {
        return api_error(
            StatusCode::CONFLICT,
            "already_exists",
            "project already exists on the desktop",
        );
    }
    let root = state.projects_root.clone();
    let archive_path = archive.clone();
    let result =
        tokio::task::spawn_blocking(move || -> std::result::Result<ProjectManifest, String> {
            let staging = root.join(format!(".istorya-import-{}", Uuid::new_v4()));
            if let Err(error) = import_bundle(&archive_path, &staging) {
                let _ = std::fs::remove_dir_all(&staging);
                return Err(error.to_string());
            }
            let manifest = match manifest_for_root(&staging) {
                Ok(manifest) => manifest,
                Err(error) => {
                    let _ = std::fs::remove_dir_all(&staging);
                    return Err(error.to_string());
                }
            };
            if manifest.project_id != expected_id {
                let _ = std::fs::remove_dir_all(&staging);
                return Err("project identity does not match".into());
            }
            let base = project_folder_name(&manifest.title);
            let mut destination = root.join(&base);
            let mut suffix = 2;
            while destination.exists() {
                destination = root.join(format!("{base}-{suffix}"));
                suffix += 1;
            }
            if let Err(error) = std::fs::rename(&staging, &destination) {
                let _ = std::fs::remove_dir_all(&staging);
                return Err(error.to_string());
            }
            Ok(manifest)
        })
        .await;
    let manifest = match result {
        Ok(Ok(manifest)) => manifest,
        Ok(Err(error)) => return api_error(StatusCode::BAD_REQUEST, "import", error),
        Err(error) => return api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error.to_string()),
    };
    if !share_all(&state) {
        if let Ok(mut shared) = state.shared.lock() {
            if !shared.iter().any(|id| id == &manifest.project_id) {
                shared.push(manifest.project_id.clone());
            }
        }
        if let Err(error) = save_file(&state) {
            return api_error(StatusCode::INTERNAL_SERVER_ERROR, "io", error.to_string());
        }
    }
    Json(PushResponse {
        manifest,
        backup: String::new(),
    })
    .into_response()
}

impl SyncHost {
    pub fn start(
        config_dir: PathBuf,
        projects_root: PathBuf,
        open_project: Arc<Mutex<Option<PathBuf>>>,
    ) -> Result<Self> {
        std::fs::create_dir_all(&config_dir)?;
        let interfaces = local_ip_address::list_afinet_netifas().unwrap_or_default();
        let host = choose_host_address(&interfaces)
            .or_else(|| local_ip_address::local_ip().ok())
            .unwrap_or(IpAddr::V4(Ipv4Addr::LOCALHOST))
            .to_string();
        let sans = host_sans(&interfaces, &host);
        let (ca_pem, issuer) = ensure_ca(&config_dir)?;
        let fingerprint = hex::encode(Sha256::digest(ca_pem.as_bytes()));
        let (leaf_pem, leaf_key) = leaf_certificate(&issuer, &host, &sans)?;
        let chain = format!("{leaf_pem}{ca_pem}");
        let stored = load_file(&config_dir);

        let listener = if stored.port == 0 {
            TcpListener::bind(("0.0.0.0", 0))?
        } else {
            TcpListener::bind(("0.0.0.0", stored.port))
                .or_else(|_| TcpListener::bind(("0.0.0.0", 0)))?
        };
        listener.set_nonblocking(true)?;
        let port = listener.local_addr()?.port();
        let host_name = format!(
            "Istorya on {}",
            std::env::var("HOSTNAME").unwrap_or_else(|_| "desktop".into())
        );
        let state = Arc::new(HostState {
            config_dir,
            projects_root,
            open_project,
            host: host.clone(),
            port,
            ca_pem,
            fingerprint,
            host_name,
            devices: Mutex::new(stored.devices),
            share_all: Mutex::new(stored.share_all),
            shared: Mutex::new(stored.shared_projects),
            pairing: Mutex::new(None),
            sync_lock: tokio::sync::Mutex::new(()),
        });
        save_file(&state)?;
        let app = Router::new()
            .route("/pair", post(pair))
            .route("/projects", get(projects).post(import_project))
            .route("/projects/{project_id}/manifest", get(manifest))
            .route("/projects/{project_id}/bundle", get(bundle).post(push))
            .layer(DefaultBodyLimit::max(512 * 1024 * 1024))
            .with_state(state.clone());

        let runtime = tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build()
            .map_err(|error| SyncError::Protocol(error.to_string()))?;
        let server = runtime.block_on(async {
            let tls = axum_server::tls_rustls::RustlsConfig::from_pem(
                chain.into_bytes(),
                leaf_key.into_bytes(),
            )
            .await
            .map_err(|error| SyncError::Protocol(error.to_string()))?;
            axum_server::from_tcp_rustls(listener, tls)
                .map_err(|error| SyncError::Protocol(error.to_string()))
        })?;
        std::thread::Builder::new()
            .name("istorya-sync-host".into())
            .spawn(move || {
                runtime.block_on(async {
                    let _ = server.serve(app.into_make_service()).await;
                });
            })
            .map_err(|error| SyncError::Protocol(error.to_string()))?;

        Ok(Self { state })
    }

    pub fn status(&self) -> HostStatus {
        HostStatus {
            running: true,
            host: self.state.host.clone(),
            port: self.state.port,
            fingerprint: self.state.fingerprint.clone(),
            shared_projects: if share_all(&self.state) {
                project_ids_in_root(&self.state.projects_root)
            } else {
                self.state
                    .shared
                    .lock()
                    .map(|shared| shared.clone())
                    .unwrap_or_default()
            },
            paired_devices: self
                .state
                .devices
                .lock()
                .map(|devices| {
                    devices
                        .iter()
                        .map(|device| PairedDeviceView {
                            id: device.id.clone(),
                            name: device.name.clone(),
                            paired_at: device.paired_at,
                        })
                        .collect()
                })
                .unwrap_or_default(),
        }
    }

    pub fn start_pairing(&self, host_override: Option<String>) -> Result<PairingOffer> {
        let token = random_token();
        let expires_at = Utc::now() + Duration::minutes(10);
        {
            let mut pairing = self
                .state
                .pairing
                .lock()
                .map_err(|_| SyncError::Protocol("pairing lock poisoned".into()))?;
            *pairing = Some(PairingSession {
                token: token.clone(),
                expires_at,
            });
        }
        let host_override = host_override
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty());
        Ok(PairingOffer {
            version: PAIRING_VERSION,
            host: host_override.unwrap_or_else(|| self.state.host.clone()),
            port: self.state.port,
            token,
            expires_at,
            ca_pem: self.state.ca_pem.clone(),
            fingerprint: self.state.fingerprint.clone(),
            host_name: self.state.host_name.clone(),
        })
    }

    pub fn set_shared_projects(&self, project_ids: Vec<String>) -> Result<()> {
        let all_ids = project_ids_in_root(&self.state.projects_root);
        let mut normalized: Vec<String> = project_ids
            .into_iter()
            .filter(|id| all_ids.iter().any(|existing| existing == id))
            .collect();
        normalized.sort();
        normalized.dedup();
        let all_selected = all_ids.is_empty() || normalized.len() == all_ids.len();
        *self
            .state
            .share_all
            .lock()
            .map_err(|_| SyncError::Protocol("share setting lock poisoned".into()))? = all_selected;
        *self
            .state
            .shared
            .lock()
            .map_err(|_| SyncError::Protocol("shared project lock poisoned".into()))? = normalized;
        save_file(&self.state)
    }

    pub fn revoke_device(&self, device_id: &str) -> Result<()> {
        self.state
            .devices
            .lock()
            .map_err(|_| SyncError::Protocol("device store lock poisoned".into()))?
            .retain(|device| device.id != device_id);
        save_file(&self.state)
    }

    pub fn projects_root(&self) -> &Path {
        &self.state.projects_root
    }

    pub fn port(&self) -> u16 {
        self.state.port
    }

    #[allow(dead_code)]
    fn _keep_duration() -> StdDuration {
        StdDuration::from_secs(1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn interface(name: &str, ip: &str) -> (String, IpAddr) {
        (
            name.to_string(),
            ip.parse::<IpAddr>().expect("valid test address"),
        )
    }

    #[test]
    fn host_address_prefers_wifi_over_vpn_and_virtual_adapters() {
        let interfaces = vec![
            interface("vEthernet (WSL (Hyper-V firewall))", "172.29.192.1"),
            interface("ZeroTier One [9e1948db63187b99]", "10.147.17.213"),
            interface("Radmin VPN", "26.247.54.69"),
            interface("Loopback Pseudo-Interface 1", "127.0.0.1"),
            interface("Wi-Fi", "192.168.1.104"),
        ];
        assert_eq!(
            choose_host_address(&interfaces),
            Some("192.168.1.104".parse::<IpAddr>().expect("valid address"))
        );
    }

    #[test]
    fn host_address_prefers_wifi_over_ethernet_on_ties() {
        let interfaces = vec![
            interface("Ethernet", "10.0.0.8"),
            interface("Wi-Fi", "192.168.1.104"),
        ];
        assert_eq!(
            choose_host_address(&interfaces),
            Some("192.168.1.104".parse::<IpAddr>().expect("valid address"))
        );
    }

    #[test]
    fn host_address_keeps_a_virtual_adapter_when_no_lan_is_available() {
        let interfaces = vec![
            interface("Loopback Pseudo-Interface 1", "127.0.0.1"),
            interface("Radmin VPN", "26.247.54.69"),
        ];
        assert_eq!(
            choose_host_address(&interfaces),
            Some("26.247.54.69".parse::<IpAddr>().expect("valid address"))
        );
    }

    #[test]
    fn host_sans_include_every_local_address_for_overrides() {
        let interfaces = vec![
            interface("Wi-Fi", "192.168.1.104"),
            interface("Radmin VPN", "26.247.54.69"),
            interface("Loopback Pseudo-Interface 1", "127.0.0.1"),
        ];
        let sans = host_sans(&interfaces, "192.168.1.104");
        assert!(sans.contains(&"192.168.1.104".to_string()));
        assert!(sans.contains(&"26.247.54.69".to_string()));
        assert!(sans.contains(&"127.0.0.1".to_string()));
        assert!(sans.contains(&"localhost".to_string()));
        assert_eq!(sans.iter().filter(|san| *san == "192.168.1.104").count(), 1);
    }
}
