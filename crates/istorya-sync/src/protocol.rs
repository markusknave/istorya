use chrono::{DateTime, Utc};
use istorya_core::sync::ProjectManifest;
use serde::{Deserialize, Serialize};

pub const PAIRING_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingOffer {
    pub version: u32,
    pub host: String,
    pub port: u16,
    pub token: String,
    pub expires_at: DateTime<Utc>,
    pub ca_pem: String,
    pub fingerprint: String,
    pub host_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairRequest {
    pub token: String,
    pub device_id: String,
    pub device_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairResponse {
    pub device_token: String,
    pub host_name: String,
    pub projects: Vec<RemoteProject>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedDevice {
    pub id: String,
    pub name: String,
    pub token: String,
    pub paired_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedDeviceView {
    pub id: String,
    pub name: String,
    pub paired_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteProject {
    pub project_id: String,
    pub title: String,
    pub revision: String,
    pub size: u64,
    pub updated_at: DateTime<Utc>,
}

impl From<ProjectManifest> for RemoteProject {
    fn from(manifest: ProjectManifest) -> Self {
        Self {
            project_id: manifest.project_id,
            title: manifest.title,
            revision: manifest.revision,
            size: manifest.size,
            updated_at: manifest.updated_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub manifest: Option<Box<ProjectManifest>>,
}

impl ApiError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            manifest: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PushResponse {
    pub manifest: ProjectManifest,
    pub backup: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostStatus {
    pub running: bool,
    pub host: String,
    pub port: u16,
    pub fingerprint: String,
    pub shared_projects: Vec<String>,
    pub paired_devices: Vec<PairedDeviceView>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SyncStatus {
    UpToDate,
    Pushed,
    Pulled,
    Downloaded,
    Conflict,
    NotLinked,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncOutcome {
    pub status: SyncStatus,
    pub message: String,
    pub local_revision: String,
    pub remote_revision: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conflict_path: Option<String>,
}

impl SyncStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::UpToDate => "up_to_date",
            Self::Pushed => "pushed",
            Self::Pulled => "pulled",
            Self::Downloaded => "downloaded",
            Self::Conflict => "conflict",
            Self::NotLinked => "not_linked",
        }
    }
}
