use crate::ai::AiConsent;
use crate::error::{IstoryaError, Result};
use crate::paths::atomic_write;
use crate::updater::UpdateChannel;
use argon2::Argon2;
use argon2::password_hash::{
    PasswordHash, PasswordHasher, PasswordVerifier, SaltString, rand_core::OsRng,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::path::{Path, PathBuf};

pub const SETTINGS_SCHEMA_VERSION: u32 = 1;
pub const DEFAULT_AUTOSAVE_MS: u32 = 5_000;
pub const MIN_AUTOSAVE_MS: u32 = 1_000;
pub const MAX_AUTOSAVE_MS: u32 = 30_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
    #[default]
    System,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "schema_version")]
    pub schema_version: u32,
    #[serde(default)]
    pub onboarding_complete: bool,
    #[serde(default)]
    pub theme: Theme,
    #[serde(default = "default_project_root")]
    pub project_root: String,
    #[serde(default)]
    pub ai_consent: AiConsent,
    #[serde(default)]
    pub low_resource_mode: bool,
    #[serde(default = "default_autosave_ms")]
    pub autosave_ms: u32,
    #[serde(default)]
    pub reduced_motion: bool,
    #[serde(default)]
    pub update_channel: UpdateChannel,
    #[serde(default)]
    pub sync_server: Option<String>,
    #[serde(default)]
    pub sync_ca_pem: Option<String>,
    #[serde(default)]
    pub sync_device_token: Option<String>,
    #[serde(default)]
    pub sync_device_id: Option<String>,
    #[serde(default)]
    pub sync_device_name: Option<String>,
}

fn schema_version() -> u32 {
    SETTINGS_SCHEMA_VERSION
}

fn default_autosave_ms() -> u32 {
    DEFAULT_AUTOSAVE_MS
}

pub fn default_project_root() -> String {
    let base = dirs::document_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("Istorya").to_string_lossy().into_owned()
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            schema_version: SETTINGS_SCHEMA_VERSION,
            onboarding_complete: false,
            theme: Theme::System,
            project_root: default_project_root(),
            ai_consent: AiConsent::Unset,
            low_resource_mode: false,
            autosave_ms: DEFAULT_AUTOSAVE_MS,
            reduced_motion: false,
            update_channel: UpdateChannel::Stable,
            sync_server: None,
            sync_ca_pem: None,
            sync_device_token: None,
            sync_device_id: None,
            sync_device_name: None,
        }
    }
}

impl AppSettings {
    /// Clamp values the interface can send, and reject an unusable project root.
    pub fn normalised(mut self) -> Result<Self> {
        self.schema_version = SETTINGS_SCHEMA_VERSION;
        self.autosave_ms = self.autosave_ms.clamp(MIN_AUTOSAVE_MS, MAX_AUTOSAVE_MS);
        let root = self.project_root.trim().to_string();
        if root.is_empty() {
            return Err(IstoryaError::invalid_input(
                "project folder cannot be empty",
            ));
        }
        self.project_root = root;
        Ok(self)
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SettingsPatch {
    pub onboarding_complete: Option<bool>,
    pub theme: Option<Theme>,
    pub project_root: Option<String>,
    pub ai_consent: Option<AiConsent>,
    pub low_resource_mode: Option<bool>,
    pub autosave_ms: Option<u32>,
    pub reduced_motion: Option<bool>,
    pub update_channel: Option<UpdateChannel>,
    #[serde(default)]
    pub sync_server: Option<Option<String>>,
    #[serde(default)]
    pub sync_ca_pem: Option<Option<String>>,
    #[serde(default)]
    pub sync_device_token: Option<Option<String>>,
    #[serde(default)]
    pub sync_device_id: Option<Option<String>>,
    #[serde(default)]
    pub sync_device_name: Option<Option<String>>,
}

impl SettingsPatch {
    fn apply(self, settings: &mut AppSettings) {
        if let Some(value) = self.onboarding_complete {
            settings.onboarding_complete = value;
        }
        if let Some(value) = self.theme {
            settings.theme = value;
        }
        if let Some(value) = self.project_root {
            settings.project_root = value;
        }
        if let Some(value) = self.ai_consent {
            settings.ai_consent = value;
        }
        if let Some(value) = self.low_resource_mode {
            settings.low_resource_mode = value;
        }
        if let Some(value) = self.autosave_ms {
            settings.autosave_ms = value;
        }
        if let Some(value) = self.reduced_motion {
            settings.reduced_motion = value;
        }
        if let Some(value) = self.update_channel {
            settings.update_channel = value;
        }
        if let Some(value) = self.sync_server {
            settings.sync_server = value;
        }
        if let Some(value) = self.sync_ca_pem {
            settings.sync_ca_pem = value;
        }
        if let Some(value) = self.sync_device_token {
            settings.sync_device_token = value;
        }
        if let Some(value) = self.sync_device_id {
            settings.sync_device_id = value;
        }
        if let Some(value) = self.sync_device_name {
            settings.sync_device_name = value;
        }
    }
}

pub struct SettingsStore {
    path: PathBuf,
}

const APP_LOCK_FILE: &str = "app-lock.json";

impl SettingsStore {
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self { path: path.into() }
    }

    pub fn default_path() -> PathBuf {
        dirs::config_dir()
            .or_else(dirs::home_dir)
            .unwrap_or_else(|| PathBuf::from("."))
            .join("istorya")
            .join("settings.json")
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn load(&self) -> Result<AppSettings> {
        if !self.path.exists() {
            return Ok(AppSettings::default());
        }
        let text = std::fs::read_to_string(&self.path)
            .map_err(|e| IstoryaError::io(format!("cannot read settings {:?}: {e}", self.path)))?;
        let settings: AppSettings = serde_json::from_str(&text).map_err(|e| {
            IstoryaError::invalid_input(format!("settings file is not valid JSON: {e}"))
        })?;
        settings.normalised()
    }

    pub fn save(&self, settings: &AppSettings) -> Result<AppSettings> {
        let settings = settings.clone().normalised()?;
        let text = serde_json::to_string_pretty(&settings)?;
        atomic_write(&self.path, format!("{text}\n").as_bytes())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&self.path, std::fs::Permissions::from_mode(0o600))?;
        }
        Ok(settings)
    }

    pub fn update(&self, patch: SettingsPatch) -> Result<AppSettings> {
        let mut settings = self.load()?;
        patch.apply(&mut settings);
        self.save(&settings)
    }

    fn app_lock_path(&self) -> PathBuf {
        self.path.with_file_name(APP_LOCK_FILE)
    }

    pub fn app_lock_status(&self) -> bool {
        self.app_lock_path().is_file()
    }

    pub fn set_app_lock(&self, password: &str, current_password: Option<&str>) -> Result<bool> {
        let password = password.trim();
        if password.chars().count() < 8 {
            return Err(IstoryaError::invalid_input(
                "app lock password must be at least 8 characters",
            ));
        }
        if password.chars().count() > 200 {
            return Err(IstoryaError::invalid_input(
                "app lock password cannot exceed 200 characters",
            ));
        }
        if self.app_lock_status() {
            let current = current_password.unwrap_or_default();
            if !self.verify_app_lock(current)? {
                return Err(IstoryaError::invalid_input(
                    "current app lock password is incorrect",
                ));
            }
        }
        let salt = SaltString::generate(&mut OsRng);
        let hash = Argon2::default()
            .hash_password(password.as_bytes(), &salt)
            .map_err(|error| {
                IstoryaError::new(crate::error::codes::INVALID_INPUT, error.to_string())
            })?;
        let record = json!({ "passwordHash": hash.to_string() });
        atomic_write(
            &self.app_lock_path(),
            format!("{}\n", serde_json::to_string_pretty(&record)?).as_bytes(),
        )?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(self.app_lock_path(), std::fs::Permissions::from_mode(0o600))?;
        }
        Ok(true)
    }

    pub fn verify_app_lock(&self, password: &str) -> Result<bool> {
        let path = self.app_lock_path();
        if !path.is_file() {
            return Ok(true);
        }
        let text = std::fs::read_to_string(&path)
            .map_err(|error| IstoryaError::io(format!("cannot read app lock: {error}")))?;
        let record: serde_json::Value = serde_json::from_str(&text).map_err(|error| {
            IstoryaError::invalid_project(format!("app lock file is not valid JSON: {error}"))
        })?;
        let hash = record
            .get("passwordHash")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| IstoryaError::invalid_project("app lock file has no password hash"))?;
        let parsed = PasswordHash::new(hash).map_err(|error| {
            IstoryaError::invalid_project(format!("app lock hash is invalid: {error}"))
        })?;
        Ok(Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok())
    }

    pub fn clear_app_lock(&self, password: &str) -> Result<bool> {
        if !self.app_lock_status() {
            return Ok(true);
        }
        if !self.verify_app_lock(password)? {
            return Err(IstoryaError::invalid_input(
                "current app lock password is incorrect",
            ));
        }
        std::fs::remove_file(self.app_lock_path())?;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn defaults_deny_ai_and_need_onboarding() {
        let settings = AppSettings::default();
        assert_eq!(settings.ai_consent, AiConsent::Unset);
        assert!(!settings.onboarding_complete);
        assert_eq!(settings.autosave_ms, DEFAULT_AUTOSAVE_MS);
    }

    #[test]
    fn round_trip_and_patch() {
        let dir = tempdir().unwrap();
        let store = SettingsStore::new(dir.path().join("settings.json"));
        let settings = AppSettings {
            project_root: dir.path().to_string_lossy().into_owned(),
            ..AppSettings::default()
        };
        store.save(&settings).unwrap();

        let updated = store
            .update(SettingsPatch {
                onboarding_complete: Some(true),
                ai_consent: Some(AiConsent::Enabled),
                autosave_ms: Some(99),
                ..SettingsPatch::default()
            })
            .unwrap();
        assert!(updated.onboarding_complete);
        assert_eq!(updated.ai_consent, AiConsent::Enabled);
        assert_eq!(updated.autosave_ms, MIN_AUTOSAVE_MS);

        let reloaded = store.load().unwrap();
        assert_eq!(reloaded, updated);
    }

    #[test]
    fn app_lock_hashes_verifies_and_clears_passwords() {
        let dir = tempdir().unwrap();
        let store = SettingsStore::new(dir.path().join("settings.json"));
        assert!(!store.app_lock_status());
        assert!(store.verify_app_lock("anything").unwrap());

        assert!(store.set_app_lock("short", None).is_err());
        assert!(store.set_app_lock("correct horse", None).unwrap());
        assert!(store.app_lock_status());
        assert!(!store.verify_app_lock("wrong horse").unwrap());
        assert!(store.verify_app_lock("correct horse").unwrap());

        let lock_text = std::fs::read_to_string(store.app_lock_path()).unwrap();
        assert!(lock_text.contains("passwordHash"));
        assert!(!lock_text.contains("correct horse"));

        assert!(store.set_app_lock("new password", None).is_err());
        assert!(store.set_app_lock("new password", Some("wrong")).is_err());
        assert!(
            store
                .set_app_lock("new password", Some("correct horse"))
                .unwrap()
        );
        assert!(!store.verify_app_lock("correct horse").unwrap());
        assert!(store.verify_app_lock("new password").unwrap());

        assert!(store.clear_app_lock("wrong").is_err());
        assert!(store.clear_app_lock("new password").unwrap());
        assert!(!store.app_lock_status());
    }

    #[test]
    fn empty_project_root_is_rejected() {
        let dir = tempdir().unwrap();
        let store = SettingsStore::new(dir.path().join("settings.json"));
        let error = store
            .update(SettingsPatch {
                project_root: Some("   ".into()),
                ..SettingsPatch::default()
            })
            .expect_err("empty root must fail");
        assert_eq!(error.code, crate::error::codes::INVALID_INPUT);
    }
}
