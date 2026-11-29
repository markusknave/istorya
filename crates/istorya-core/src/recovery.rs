use crate::error::{IstoryaError, Result};
use crate::paths::atomic_write;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const RECOVERY_DIR: &str = ".istorya/recovery";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryEntry {
    pub document_id: String,
    pub content: String,
    pub created_at: DateTime<Utc>,
    pub base_hash: String,
}

pub struct RecoveryStore {
    dir: PathBuf,
}

impl RecoveryStore {
    pub fn new(project_root: impl Into<PathBuf>) -> Self {
        let dir = project_root.into().join(Path::new(RECOVERY_DIR));
        Self { dir }
    }

    pub fn ensure_dir(&self) -> Result<()> {
        std::fs::create_dir_all(&self.dir)?;
        Ok(())
    }

    fn entry_path(&self, document_id: &str) -> Result<PathBuf> {
        let id = Uuid::parse_str(document_id)
            .map_err(|_| IstoryaError::invalid_input("document id is not a UUID"))?;
        Ok(self.dir.join(format!("{id}.json")))
    }

    pub fn checkpoint(
        &self,
        document_id: &str,
        content: &str,
        base_hash: &str,
    ) -> Result<RecoveryEntry> {
        let entry = RecoveryEntry {
            document_id: document_id.to_string(),
            content: content.to_string(),
            created_at: Utc::now(),
            base_hash: base_hash.to_string(),
        };
        let path = self.entry_path(document_id)?;
        let text = serde_json::to_string(&entry)?;
        atomic_write(&path, format!("{text}\n").as_bytes())?;
        Ok(entry)
    }

    pub fn list(&self) -> Vec<RecoveryEntry> {
        let entries = match std::fs::read_dir(&self.dir) {
            Ok(entries) => entries,
            Err(_) => return Vec::new(),
        };
        let mut result = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|value| value.to_str()) != Some("json") {
                continue;
            }
            let Ok(text) = std::fs::read_to_string(&path) else {
                continue;
            };
            if let Ok(parsed) = serde_json::from_str::<RecoveryEntry>(&text) {
                result.push(parsed);
            }
        }
        result.sort_by_key(|entry| std::cmp::Reverse(entry.created_at));
        result
    }

    pub fn read(&self, document_id: &str) -> Result<Option<RecoveryEntry>> {
        let path = self.entry_path(document_id)?;
        if !path.exists() {
            return Ok(None);
        }
        let text = std::fs::read_to_string(&path)?;
        let entry: RecoveryEntry = serde_json::from_str(&text)?;
        Ok(Some(entry))
    }

    pub fn discard(&self, document_id: &str) -> Result<()> {
        let path = self.entry_path(document_id)?;
        match std::fs::remove_file(&path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(IstoryaError::io(format!(
                "cannot remove recovery entry {:?}: {error}",
                path
            ))),
        }
    }
}

pub fn hash_content(content: &str) -> String {
    let digest = Sha256::digest(content.as_bytes());
    hex::encode(digest)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn checkpoint_list_discard() {
        let dir = tempdir().unwrap();
        let store = RecoveryStore::new(dir.path());
        let id = Uuid::new_v4().to_string();
        let entry = store.checkpoint(&id, "draft text", "abc").unwrap();
        assert_eq!(entry.content, "draft text");
        assert_eq!(store.list().len(), 1);
        assert_eq!(store.read(&id).unwrap().unwrap().base_hash, "abc");
        store.discard(&id).unwrap();
        assert!(store.list().is_empty());
        store.discard(&id).unwrap();
    }

    #[test]
    fn rejects_non_uuid_document_id() {
        let dir = tempdir().unwrap();
        let store = RecoveryStore::new(dir.path());
        assert!(store.checkpoint("../escape", "x", "y").is_err());
    }

    #[test]
    fn corrupt_entries_are_skipped() {
        let dir = tempdir().unwrap();
        let store = RecoveryStore::new(dir.path());
        store.ensure_dir().unwrap();
        std::fs::write(store.dir.join("broken.json"), "{not json").unwrap();
        assert!(store.list().is_empty());
    }
}
