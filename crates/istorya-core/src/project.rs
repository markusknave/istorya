use crate::db::{ProjectDb, SCHEMA_VERSION};
use crate::error::{IstoryaError, Result, codes};
use crate::index::{self, IndexReport, SearchResults};
use crate::integrity::{self, IntegrityReport};
use crate::manuscript::{
    BookNode, DocType, Document, Manuscript, ScanIssue, ScanResult, count_words,
};
use crate::paths::{atomic_write, validate_relative};
use crate::recovery::{RecoveryStore, hash_content};
use crate::versions::{VersionInfo, VersionStore};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const MANIFEST_FILE: &str = "istorya.yaml";
pub const CURRENT_FORMAT_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectPaths {
    #[serde(default = "default_manuscript_path")]
    pub manuscript: String,
    #[serde(default = "default_assets_path")]
    pub assets: String,
    #[serde(default = "default_database_path")]
    pub database: String,
}

fn default_manuscript_path() -> String {
    "manuscript".into()
}
fn default_assets_path() -> String {
    "assets".into()
}
fn default_database_path() -> String {
    "istorya.db".into()
}

impl Default for ProjectPaths {
    fn default() -> Self {
        Self {
            manuscript: default_manuscript_path(),
            assets: default_assets_path(),
            database: default_database_path(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Manifest {
    pub format: String,
    pub format_version: u32,
    pub project_id: Uuid,
    pub title: String,
    #[serde(default)]
    pub author: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    #[serde(default = "default_minimum_app_version")]
    pub minimum_app_version: String,
    #[serde(default)]
    pub paths: ProjectPaths,
}

fn default_minimum_app_version() -> String {
    "0.1.0".into()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryView {
    pub document_id: String,
    pub title: String,
    pub created_at: DateTime<Utc>,
    pub content: String,
    pub word_count: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSnapshot {
    pub manifest: Manifest,
    pub project_path: String,
    pub books: Vec<BookNode>,
    pub scan_issues: Vec<ScanIssue>,
    pub integrity: IntegrityReport,
    pub recovery: Vec<RecoveryView>,
    pub total_words: u32,
    pub schema_version: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    pub id: String,
    pub title: String,
    pub author: String,
    pub path: String,
    pub updated_at: Option<DateTime<Utc>>,
    pub word_count: u32,
}

pub struct Project {
    root: PathBuf,
    manifest: Manifest,
    db: ProjectDb,
    manuscript: Manuscript,
    recovery: RecoveryStore,
    versions: VersionStore,
}

impl std::fmt::Debug for Project {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Project")
            .field("root", &self.root)
            .field("title", &self.manifest.title)
            .finish_non_exhaustive()
    }
}

impl Project {
    pub fn create(root: &Path, title: &str, author: &str) -> Result<Self> {
        let title = validate_project_title(title)?;
        if root.exists() {
            if !root.is_dir() {
                return Err(IstoryaError::invalid_project(format!(
                    "{:?} exists and is not a folder",
                    root
                )));
            }
            let mut entries = std::fs::read_dir(root)?;
            if entries.next().is_some() {
                return Err(IstoryaError::invalid_project(format!(
                    "{:?} is not empty; choose a new folder or open an existing project",
                    root
                )));
            }
        }
        std::fs::create_dir_all(root)?;
        let root = root.canonicalize()?;

        std::fs::create_dir_all(root.join("manuscript").join("books"))?;
        std::fs::create_dir_all(root.join("research"))?;
        std::fs::create_dir_all(root.join("notes"))?;
        std::fs::create_dir_all(root.join("assets"))?;
        std::fs::create_dir_all(root.join(".istorya").join("recovery"))?;
        std::fs::create_dir_all(root.join(".istorya").join("versions"))?;
        std::fs::create_dir_all(root.join(".istorya").join("backups"))?;
        std::fs::create_dir_all(root.join(".istorya").join("logs"))?;

        let now = Utc::now();
        let manifest = Manifest {
            format: "istorya-project".into(),
            format_version: CURRENT_FORMAT_VERSION,
            project_id: Uuid::new_v4(),
            title,
            author: author.trim().to_string(),
            created_at: now,
            updated_at: now,
            minimum_app_version: env!("CARGO_PKG_VERSION").to_string(),
            paths: ProjectPaths::default(),
        };
        write_manifest(&root, &manifest)?;

        let db = ProjectDb::open(
            &root.join(&manifest.paths.database),
            &root.join(".istorya").join("backups"),
        )?;
        let manuscript = Manuscript::new(&root);
        manuscript.ensure_dirs()?;

        let book = manuscript.create_book("Book One", Some(1))?;
        manuscript.create_chapter(&book.id, "Chapter One", Some(1))?;

        drop(db);
        Self::open(&root)
    }

    pub fn open(root: &Path) -> Result<Self> {
        let root = root.canonicalize().map_err(|error| {
            IstoryaError::invalid_project(format!("cannot open {:?}: {error}", root))
        })?;
        let manifest = read_manifest(&root)?;
        validate_manifest(&manifest)?;

        let database_path = root.join(&manifest.paths.database);
        validate_relative(Path::new(&manifest.paths.database))?;
        let db = ProjectDb::open(&database_path, &root.join(".istorya").join("backups"))?;

        let project = Self {
            manuscript: Manuscript::new(&root),
            recovery: RecoveryStore::new(&root),
            versions: VersionStore::new(&root),
            root,
            manifest,
            db,
        };
        project.reindex()?;
        Ok(project)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn manifest(&self) -> &Manifest {
        &self.manifest
    }

    pub fn db(&self) -> &ProjectDb {
        &self.db
    }

    pub fn scan(&self) -> ScanResult {
        self.manuscript.scan()
    }

    pub fn snapshot(&self) -> ProjectSnapshot {
        let scan = self.manuscript.scan();
        let integrity = integrity::check(&scan, &self.db);
        ProjectSnapshot {
            manifest: self.manifest.clone(),
            project_path: self.root.to_string_lossy().into_owned(),
            total_words: scan.total_words(),
            books: scan.books,
            scan_issues: scan.issues,
            integrity,
            recovery: self.recovery_entries(),
            schema_version: SCHEMA_VERSION,
        }
    }

    pub fn create_book(&self, title: &str, order: Option<i64>) -> Result<Document> {
        let document = self.manuscript.create_book(title, order)?;
        self.reindex()?;
        Ok(document)
    }

    pub fn create_chapter(
        &self,
        book_id: &str,
        title: &str,
        order: Option<i64>,
    ) -> Result<Document> {
        let document = self.manuscript.create_chapter(book_id, title, order)?;
        self.reindex()?;
        Ok(document)
    }

    pub fn create_scene(
        &self,
        chapter_id: &str,
        title: &str,
        order: Option<i64>,
    ) -> Result<Document> {
        let document = self.manuscript.create_scene(chapter_id, title, order)?;
        self.reindex()?;
        Ok(document)
    }

    pub fn read_document(&self, document_id: &str) -> Result<Document> {
        self.manuscript.read(document_id)
    }

    /// Save a document body. Automatic version snapshots are throttled; manual
    /// saves (version restore, explicit snapshot) always record one.
    pub fn save_document(
        &self,
        document_id: &str,
        content: &str,
        manual: bool,
    ) -> Result<Document> {
        let before = self.manuscript.read(document_id)?;
        let after = self.manuscript.write(document_id, content)?;
        if before.content != after.content {
            self.versions
                .snapshot(self.db.connection(), &after, manual)?;
        }
        self.recovery.discard(document_id)?;
        self.index_saved(&after)?;
        Ok(after)
    }

    /// Reconcile the search index with the manuscript. Unchanged documents keep
    /// their existing rows; removed files drop out of the index.
    pub fn reindex(&self) -> Result<IndexReport> {
        let scan = self.manuscript.scan();
        let mut report = IndexReport::default();
        let mut present: HashSet<String> = HashSet::new();

        for book in &scan.books {
            present.insert(book.id.clone());
            let document = self.manuscript.read_relative(&book.path, DocType::Book)?;
            track(
                index::upsert(self.db.connection(), &document, Some(&book.id), None)?,
                &mut report,
            );
            for chapter in &book.chapters {
                present.insert(chapter.id.clone());
                let document = self
                    .manuscript
                    .read_relative(&chapter.path, DocType::Chapter)?;
                track(
                    index::upsert(
                        self.db.connection(),
                        &document,
                        Some(&book.id),
                        Some(&chapter.id),
                    )?,
                    &mut report,
                );
                for scene in &chapter.scenes {
                    present.insert(scene.id.clone());
                    let document = self.manuscript.read_relative(&scene.path, DocType::Scene)?;
                    track(
                        index::upsert(
                            self.db.connection(),
                            &document,
                            Some(&book.id),
                            Some(&chapter.id),
                        )?,
                        &mut report,
                    );
                }
            }
        }

        for stale in index::indexed_ids(self.db.connection())? {
            if !present.contains(&stale) && index::remove(self.db.connection(), &stale)? {
                report.removed += 1;
            }
        }
        Ok(report)
    }

    pub fn search(&self, query: &str, limit: usize) -> Result<SearchResults> {
        index::search(self.db.connection(), query, limit)
    }

    fn index_saved(&self, document: &Document) -> Result<()> {
        match index::context(self.db.connection(), &document.id)? {
            Some(context) => {
                index::upsert(
                    self.db.connection(),
                    document,
                    context.book_id.as_deref(),
                    context.chapter_id.as_deref(),
                )?;
                Ok(())
            }
            None => {
                self.reindex()?;
                Ok(())
            }
        }
    }

    pub fn checkpoint(&self, document_id: &str, content: &str) -> Result<()> {
        let saved = self.manuscript.read(document_id)?;
        if saved.content == content {
            self.recovery.discard(document_id)?;
            return Ok(());
        }
        self.recovery
            .checkpoint(document_id, content, &hash_content(&saved.content))?;
        Ok(())
    }

    pub fn recovery_entries(&self) -> Vec<RecoveryView> {
        let mut views = Vec::new();
        for entry in self.recovery.list() {
            match self.manuscript.read(&entry.document_id) {
                Ok(document) => {
                    if document.content == entry.content {
                        let _ = self.recovery.discard(&entry.document_id);
                        continue;
                    }
                    views.push(RecoveryView {
                        document_id: entry.document_id,
                        title: document.title,
                        created_at: entry.created_at,
                        word_count: count_words(&entry.content),
                        content: entry.content,
                    });
                }
                Err(_) => views.push(RecoveryView {
                    document_id: entry.document_id,
                    title: "Deleted document".into(),
                    created_at: entry.created_at,
                    word_count: count_words(&entry.content),
                    content: entry.content,
                }),
            }
        }
        views
    }

    pub fn discard_recovery(&self, document_id: &str) -> Result<()> {
        self.recovery.discard(document_id)
    }

    pub fn restore_recovery(&self, document_id: &str) -> Result<Document> {
        let entry = self
            .recovery
            .read(document_id)?
            .ok_or_else(|| IstoryaError::not_found("recovery entry is gone"))?;
        let document = self.save_document(document_id, &entry.content, true)?;
        self.recovery.discard(document_id)?;
        Ok(document)
    }

    pub fn versions(&self, document_id: &str) -> Result<Vec<VersionInfo>> {
        self.versions.list(self.db.connection(), document_id)
    }

    pub fn read_version(&self, document_id: &str, version_id: &str) -> Result<String> {
        self.versions
            .read(self.db.connection(), document_id, version_id)
    }

    pub fn restore_version(&self, document_id: &str, version_id: &str) -> Result<Document> {
        let content = self.read_version(document_id, version_id)?;
        self.save_document(document_id, &content, true)
    }

    pub fn integrity(&self) -> IntegrityReport {
        let scan = self.manuscript.scan();
        integrity::check(&scan, &self.db)
    }
}

fn validate_project_title(title: &str) -> Result<String> {
    let title = title.trim();
    if title.is_empty() {
        return Err(IstoryaError::invalid_input("project title cannot be empty"));
    }
    if title.chars().count() > 200 {
        return Err(IstoryaError::invalid_input(
            "project title cannot exceed 200 characters",
        ));
    }
    Ok(title.to_string())
}

fn track(changed: bool, report: &mut IndexReport) {
    if changed {
        report.indexed += 1;
    } else {
        report.unchanged += 1;
    }
}

fn read_manifest(root: &Path) -> Result<Manifest> {
    let path = root.join(MANIFEST_FILE);
    let text = std::fs::read_to_string(&path).map_err(|error| {
        IstoryaError::invalid_project(format!("{:?} is not an Istorya project: {error}", root))
    })?;
    let manifest: Manifest = serde_yaml_ng::from_str(&text)
        .map_err(|error| IstoryaError::invalid_project(format!("manifest is invalid: {error}")))?;
    Ok(manifest)
}

fn write_manifest(root: &Path, manifest: &Manifest) -> Result<()> {
    let text = serde_yaml_ng::to_string(manifest)?;
    atomic_write(&root.join(MANIFEST_FILE), text.as_bytes())
}

fn validate_manifest(manifest: &Manifest) -> Result<()> {
    if manifest.format != "istorya-project" {
        return Err(IstoryaError::invalid_project(format!(
            "unknown project format {:?}",
            manifest.format
        )));
    }
    if manifest.format_version > CURRENT_FORMAT_VERSION {
        return Err(IstoryaError::new(
            codes::UNSUPPORTED_FORMAT,
            format!(
                "project format {} is newer than this build supports ({})",
                manifest.format_version, CURRENT_FORMAT_VERSION
            ),
        ));
    }
    if manifest.format_version == 0 {
        return Err(IstoryaError::invalid_project(
            "project format version is missing",
        ));
    }
    validate_project_title(&manifest.title)?;
    validate_relative(Path::new(&manifest.paths.manuscript))?;
    validate_relative(Path::new(&manifest.paths.assets))?;
    validate_relative(Path::new(&manifest.paths.database))?;
    if manifest.paths.manuscript != "manuscript"
        || manifest.paths.assets != "assets"
        || manifest.paths.database != "istorya.db"
    {
        return Err(IstoryaError::invalid_project(
            "format version 1 requires the standard manuscript, assets, and database paths",
        ));
    }
    Ok(())
}

pub fn list_projects(root: &Path) -> Vec<ProjectSummary> {
    let entries = match std::fs::read_dir(root) {
        Ok(entries) => entries,
        Err(_) => return Vec::new(),
    };
    let mut projects = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() || !path.join(MANIFEST_FILE).is_file() {
            continue;
        }
        let Ok(manifest) = read_manifest(&path) else {
            continue;
        };
        if validate_manifest(&manifest).is_err() {
            continue;
        }
        let scan = Manuscript::new(&path).scan();
        let updated_at = newest_mtime(&path.join("manuscript")).or(Some(manifest.updated_at));
        projects.push(ProjectSummary {
            id: manifest.project_id.to_string(),
            title: manifest.title,
            author: manifest.author,
            path: path.to_string_lossy().into_owned(),
            updated_at,
            word_count: scan.total_words(),
        });
    }
    projects.sort_by_key(|project| std::cmp::Reverse(project.updated_at));
    projects
}

fn newest_mtime(root: &Path) -> Option<DateTime<Utc>> {
    let mut newest: Option<std::time::SystemTime> = None;
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
                continue;
            }
            if path.extension().and_then(|value| value.to_str()) != Some("md") {
                continue;
            }
            let Ok(metadata) = entry.metadata() else {
                continue;
            };
            let Ok(modified) = metadata.modified() else {
                continue;
            };
            if newest.map(|current| modified > current).unwrap_or(true) {
                newest = Some(modified);
            }
        }
    }
    newest.map(DateTime::<Utc>::from)
}
