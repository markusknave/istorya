use crate::error::{Result, SyncError};
use chrono::{DateTime, Utc};
use istorya_core::paths::atomic_write;
use istorya_core::project::{Project, list_projects};
use istorya_core::sync::{ConflictMarker, read_conflict_marker, read_sync_state, write_sync_state};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictSummary {
    pub path: String,
    pub title: String,
    pub source_path: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictDocumentView {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub local: Option<String>,
    pub remote: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictReviewView {
    pub conflict_path: String,
    pub source_path: String,
    pub title: String,
    pub created_at: DateTime<Utc>,
    pub documents: Vec<ConflictDocumentView>,
    pub local_only_documents: usize,
    pub remote_only_documents: usize,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictResolutionInput {
    pub document_id: String,
    pub content: String,
    #[serde(default)]
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictResolutionReport {
    pub conflict_path: String,
    pub source_path: String,
    pub resolved_documents: usize,
    pub record_path: String,
    pub removed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ResolutionRecord {
    conflict_path: String,
    source_path: String,
    resolved_at: DateTime<Utc>,
    documents: Vec<ResolvedDocument>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ResolvedDocument {
    document_id: String,
    source: String,
}

fn canonical_under(root: &Path, path: &Path) -> Result<PathBuf> {
    let root = std::fs::canonicalize(root)
        .map_err(|error| SyncError::Protocol(format!("cannot resolve projects folder: {error}")))?;
    let path = std::fs::canonicalize(path).map_err(|error| {
        SyncError::Protocol(format!("cannot resolve conflict project: {error}"))
    })?;
    if !path.starts_with(&root) {
        return Err(SyncError::Protocol(
            "conflict project is outside the projects folder".into(),
        ));
    }
    Ok(path)
}

fn open_pair(
    projects_root: &Path,
    conflict_path: &Path,
) -> Result<(Project, Project, ConflictMarker)> {
    let conflict_root = canonical_under(projects_root, conflict_path)?;
    let marker = read_conflict_marker(&conflict_root)?.ok_or_else(|| {
        SyncError::Protocol("this project is not a marked synchronization conflict".into())
    })?;
    let source_root = canonical_under(projects_root, Path::new(&marker.source_path))?;
    if source_root == conflict_root {
        return Err(SyncError::Protocol(
            "conflict project points at itself".into(),
        ));
    }
    let local = Project::open(&source_root)?;
    let remote = Project::open(&conflict_root)?;
    if local.manifest().project_id != remote.manifest().project_id {
        return Err(SyncError::Protocol(
            "conflict copies do not share a project identity".into(),
        ));
    }
    Ok((local, remote, marker))
}

struct DocumentContent {
    title: String,
    kind: String,
    content: String,
}

fn project_documents(project: &Project) -> Result<BTreeMap<String, DocumentContent>> {
    let snapshot = project.snapshot();
    let mut documents = BTreeMap::new();
    for book in snapshot.books {
        for chapter in book.chapters {
            let content = project.read_document(&chapter.id)?.content;
            documents.insert(
                chapter.id.clone(),
                DocumentContent {
                    title: chapter.title,
                    kind: "chapter".into(),
                    content,
                },
            );
            for scene in chapter.scenes {
                let content = project.read_document(&scene.id)?.content;
                documents.insert(
                    scene.id,
                    DocumentContent {
                        title: scene.title,
                        kind: "scene".into(),
                        content,
                    },
                );
            }
        }
    }
    Ok(documents)
}

pub fn list_conflicts(projects_root: &Path) -> Result<Vec<ConflictSummary>> {
    let mut conflicts = Vec::new();
    for summary in list_projects(projects_root) {
        let path = Path::new(&summary.path);
        let Ok(marker) = read_conflict_marker(path) else {
            continue;
        };
        let Some(marker) = marker else {
            continue;
        };
        conflicts.push(ConflictSummary {
            path: summary.path,
            title: summary.title,
            source_path: marker.source_path,
            created_at: marker.created_at,
        });
    }
    conflicts.sort_by_key(|left| std::cmp::Reverse(left.created_at));
    Ok(conflicts)
}

pub fn review_conflict(projects_root: &Path, conflict_path: &Path) -> Result<ConflictReviewView> {
    let (local, remote, marker) = open_pair(projects_root, conflict_path)?;
    let local_documents = project_documents(&local)?;
    let remote_documents = project_documents(&remote)?;
    let local_only = local_documents
        .keys()
        .filter(|id| !remote_documents.contains_key(*id))
        .count();
    let remote_only = remote_documents
        .keys()
        .filter(|id| !local_documents.contains_key(*id))
        .count();
    let documents = local_documents
        .iter()
        .filter_map(|(id, local_document)| {
            let remote_document = remote_documents.get(id)?;
            Some(ConflictDocumentView {
                id: id.clone(),
                title: local_document.title.clone(),
                kind: local_document.kind.clone(),
                local: Some(local_document.content.clone()),
                remote: Some(remote_document.content.clone()),
            })
        })
        .collect();
    Ok(ConflictReviewView {
        conflict_path: conflict_path.to_string_lossy().into_owned(),
        source_path: marker.source_path,
        title: local.manifest().title.clone(),
        created_at: marker.created_at,
        documents,
        local_only_documents: local_only,
        remote_only_documents: remote_only,
    })
}

pub fn resolve_conflict(
    projects_root: &Path,
    conflict_path: &Path,
    resolutions: Vec<ConflictResolutionInput>,
    remove_copy: bool,
) -> Result<ConflictResolutionReport> {
    let (local, _remote, marker) = open_pair(projects_root, conflict_path)?;
    if resolutions.is_empty() {
        return Err(SyncError::Protocol(
            "no document resolutions were supplied".into(),
        ));
    }
    let local_ids = project_documents(&local)?;
    let mut resolved = Vec::with_capacity(resolutions.len());
    for resolution in resolutions {
        if !local_ids.contains_key(&resolution.document_id) {
            return Err(SyncError::Protocol(format!(
                "document {} is not in the local project",
                resolution.document_id
            )));
        }
        let content = resolution
            .content
            .trim_end_matches(['\r', '\n'])
            .to_string();
        local.save_document(&resolution.document_id, &content, false)?;
        resolved.push(ResolvedDocument {
            document_id: resolution.document_id,
            source: if resolution.source.is_empty() {
                "merge".into()
            } else {
                resolution.source
            },
        });
    }
    let record = ResolutionRecord {
        conflict_path: conflict_path.to_string_lossy().into_owned(),
        source_path: marker.source_path.clone(),
        resolved_at: Utc::now(),
        documents: resolved,
    };
    let directory = local.root().join(".istorya/conflict-resolutions");
    std::fs::create_dir_all(&directory)?;
    let stamp = record.resolved_at.format("%Y%m%dT%H%M%S%.3f");
    let record_path = directory.join(format!("resolution-{stamp}.json"));
    let text = serde_json::to_string_pretty(&record)?;
    atomic_write(&record_path, format!("{text}\n").as_bytes())?;
    if let Some(mut state) = read_sync_state(local.root())? {
        state.last_remote_revision = marker.remote_revision.clone();
        state.last_error = None;
        write_sync_state(local.root(), &state)?;
    }
    if remove_copy {
        let conflict_root = canonical_under(projects_root, conflict_path)?;
        std::fs::remove_dir_all(&conflict_root)?;
    }
    Ok(ConflictResolutionReport {
        conflict_path: conflict_path.to_string_lossy().into_owned(),
        source_path: marker.source_path,
        resolved_documents: record.documents.len(),
        record_path: record_path.to_string_lossy().into_owned(),
        removed: remove_copy,
    })
}
