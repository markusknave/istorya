use crate::ai::AiGate;
use crate::ai_manager::{
    self, AiAssistantResult, AiContextResult, AiIndexStatus, AiJobView, AssistantRequest,
};
use crate::db::{ProjectDb, SCHEMA_VERSION};
use crate::error::{IstoryaError, Result, codes};
use crate::index::{self, IndexReport, SearchResults};
use crate::integrity::{self, IntegrityReport};
use crate::manuscript::{
    BookNode, DocType, Document, Manuscript, ScanIssue, ScanResult, count_words,
};
use crate::mentions::{self, MentionView};
use crate::paths::{atomic_write, validate_relative};
use crate::reader::{
    self, ReaderAnnotationView, ReaderBookmarkView, ReaderProfileView, ReaderSearchResults,
    ReaderView, SpoilerAuditView, SpoilerDecisionView,
};
use crate::recovery::{RecoveryStore, hash_content};
use crate::versions::{VersionInfo, VersionStore};
use crate::wiki::{
    self, EntityDetail, EntityReferenceView, EntitySummary, EntityType, NewEntityInput,
    NewEntityReferenceInput, NewEntityTypeInput, NewFieldInput, NewRelationshipInput,
    RelationshipView, UpdateEntityInput, UpdateEntityTypeInput, UpdateRelationshipInput,
    WikiSearchResults,
};
use chrono::{DateTime, Utc};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::io::Read;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const MANIFEST_FILE: &str = "istorya.yaml";
pub const CURRENT_FORMAT_VERSION: u32 = 1;
const MAX_SEARCH_FILE_BYTES: u64 = 4 * 1024 * 1024;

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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CanonBranch {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub is_default: bool,
    pub created_at: String,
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

    pub fn backup(&self) -> Result<String> {
        let directory = self.root.join(".istorya").join("backups");
        std::fs::create_dir_all(&directory)?;
        let target = directory.join(format!(
            "manual-{}.sqlite",
            Utc::now().format("%Y%m%d-%H%M%S")
        ));
        let path = self.db.backup_to(&target)?;
        Ok(path.to_string_lossy().to_string())
    }

    pub fn canon_branches(&self) -> Result<Vec<CanonBranch>> {
        let mut statement = self.db.connection().prepare(
            "SELECT id, name, parent_id, is_default, created_at
             FROM canon_branches
             ORDER BY is_default DESC, created_at ASC",
        )?;
        let rows = statement.query_map([], |row| {
            Ok(CanonBranch {
                id: row.get(0)?,
                name: row.get(1)?,
                parent_id: row.get(2)?,
                is_default: row.get::<_, i64>(3)? != 0,
                created_at: row.get(4)?,
            })
        })?;
        let mut branches = Vec::new();
        for row in rows {
            branches.push(row?);
        }
        Ok(branches)
    }

    pub fn create_canon_branch(&self, name: &str, parent_id: Option<&str>) -> Result<CanonBranch> {
        let name = name.trim();
        if name.is_empty() {
            return Err(IstoryaError::invalid_input("canon branch name is empty"));
        }
        if let Some(parent) = parent_id {
            let exists: i64 = self.db.connection().query_row(
                "SELECT count(*) FROM canon_branches WHERE id = ?1",
                params![parent],
                |row| row.get(0),
            )?;
            if exists == 0 {
                return Err(IstoryaError::new(
                    codes::NOT_FOUND,
                    "parent canon branch not found",
                ));
            }
        }
        let id = Uuid::new_v4().to_string();
        let created_at = Utc::now().to_rfc3339();
        self.db.connection().execute(
            "INSERT INTO canon_branches(id, name, parent_id, is_default, created_at)
             VALUES (?1, ?2, ?3, 0, ?4)",
            params![id, name, parent_id, created_at],
        )?;
        Ok(CanonBranch {
            id,
            name: name.to_string(),
            parent_id: parent_id.map(str::to_string),
            is_default: false,
            created_at,
        })
    }

    pub fn set_default_canon_branch(&self, branch_id: &str) -> Result<()> {
        let conn = self.db.connection();
        let transaction = conn.unchecked_transaction()?;
        transaction.execute("UPDATE canon_branches SET is_default = 0", [])?;
        let changed = transaction.execute(
            "UPDATE canon_branches SET is_default = 1 WHERE id = ?1",
            params![branch_id],
        )?;
        if changed == 0 {
            return Err(IstoryaError::new(
                codes::NOT_FOUND,
                "canon branch not found",
            ));
        }
        Ok(transaction.commit()?)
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

    pub fn set_document_status(&self, document_id: &str, status: Option<&str>) -> Result<Document> {
        let document = self.manuscript.write_status(document_id, status)?;
        self.index_saved(&document)?;
        Ok(document)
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
        mentions::rebuild_all(self.db.connection())?;
        Ok(report)
    }

    pub fn reader_profiles(&self) -> Result<Vec<ReaderProfileView>> {
        reader::list_profiles(self.db.connection())
    }

    pub fn create_reader_profile(
        &self,
        name: &str,
        canon_branch_id: &str,
    ) -> Result<ReaderProfileView> {
        reader::create_profile(self.db.connection(), name, canon_branch_id)
    }

    pub fn set_reader_profile_branch(
        &self,
        profile_id: &str,
        canon_branch_id: &str,
    ) -> Result<ReaderProfileView> {
        reader::set_profile_branch(self.db.connection(), profile_id, canon_branch_id)
    }

    pub fn delete_reader_profile(&self, profile_id: &str) -> Result<()> {
        reader::delete_profile(self.db.connection(), profile_id)
    }

    pub fn reader_progression(&self, profile_id: &str) -> Result<Vec<String>> {
        reader::progression(self.db.connection(), profile_id)
    }

    pub fn reveal_for_reader(&self, profile_id: &str, document_id: &str) -> Result<()> {
        reader::reveal_document(self.db.connection(), profile_id, document_id)
    }

    pub fn reset_reader_progress(&self, profile_id: &str) -> Result<()> {
        reader::reset_progress(self.db.connection(), profile_id)
    }

    pub fn progression_impact_preview(
        &self,
        proposed_order: &[String],
    ) -> Result<Vec<reader::ProgressionImpactView>> {
        reader::progression_impact_report(self.db.connection(), &self.manuscript, proposed_order)
    }

    pub fn spoiler_report(
        &self,
        profile_id: &str,
        limit: usize,
    ) -> Result<Vec<SpoilerDecisionView>> {
        reader::spoiler_report(self.db.connection(), profile_id, limit)
    }

    pub fn set_manual_reveal(
        &self,
        profile_id: &str,
        subject_type: &str,
        subject_id: &str,
        revealed: bool,
    ) -> Result<()> {
        reader::set_manual_reveal(
            self.db.connection(),
            profile_id,
            subject_type,
            subject_id,
            revealed,
        )
    }

    pub fn clear_manual_reveal(
        &self,
        profile_id: &str,
        subject_type: &str,
        subject_id: &str,
    ) -> Result<()> {
        reader::clear_manual_reveal(self.db.connection(), profile_id, subject_type, subject_id)
    }

    pub fn spoiler_audit(&self, profile_id: &str, limit: usize) -> Result<Vec<SpoilerAuditView>> {
        reader::audit(self.db.connection(), profile_id, limit)
    }

    pub fn advance_reader(&self, profile_id: &str) -> Result<Option<String>> {
        reader::advance(self.db.connection(), profile_id)
    }

    pub fn reader_view(&self, profile_id: &str) -> Result<ReaderView> {
        reader::reader_view(self.db.connection(), &self.manuscript, profile_id)
    }

    pub fn ai_enqueue_job(
        &self,
        gate: &AiGate,
        task: &str,
        prompt: &str,
        profile_id: &str,
        context_profile_id: Option<&str>,
    ) -> Result<AiJobView> {
        ai_manager::enqueue_job(
            self.db.connection(),
            gate,
            task,
            prompt,
            profile_id,
            context_profile_id,
        )
    }

    pub fn ai_jobs(&self, gate: &AiGate, limit: usize) -> Result<Vec<AiJobView>> {
        ai_manager::list_jobs(self.db.connection(), gate, limit)
    }

    pub fn ai_cancel_job(&self, gate: &AiGate, job_id: &str) -> Result<()> {
        ai_manager::cancel_job(self.db.connection(), gate, job_id)
    }

    pub fn ai_retry_job(&self, gate: &AiGate, job_id: &str) -> Result<()> {
        ai_manager::retry_job(self.db.connection(), gate, job_id)
    }

    pub fn ai_process_jobs(&self, gate: &AiGate, limit: usize) -> Result<Vec<AiJobView>> {
        ai_manager::process_jobs(self.db.connection(), &self.manuscript, gate, limit)
    }

    pub fn ai_reindex(&self, gate: &AiGate) -> Result<AiIndexStatus> {
        ai_manager::reindex(self.db.connection(), &self.manuscript, gate)
    }

    pub fn ai_context(
        &self,
        gate: &AiGate,
        profile_id: &str,
        query: &str,
        limit: usize,
    ) -> Result<AiContextResult> {
        ai_manager::build_context(
            self.db.connection(),
            &self.manuscript,
            gate,
            profile_id,
            query,
            limit,
        )
    }

    pub fn ai_run_check(
        &self,
        gate: &AiGate,
        profile_id: &str,
        prompt: &str,
    ) -> Result<crate::ai_manager::AiFindingView> {
        ai_manager::run_check(
            self.db.connection(),
            &self.manuscript,
            gate,
            profile_id,
            prompt,
        )
    }

    pub fn ai_run_language_check(
        &self,
        gate: &AiGate,
        profile_id: &str,
        prompt: &str,
    ) -> Result<crate::ai_manager::AiFindingView> {
        ai_manager::run_language_check(
            self.db.connection(),
            &self.manuscript,
            gate,
            profile_id,
            prompt,
        )
    }

    pub fn ai_run_assistant(
        &self,
        gate: &AiGate,
        profile_id: &str,
        task: &str,
        prompt: &str,
        limit: usize,
        context_profile_id: Option<&str>,
    ) -> Result<AiAssistantResult> {
        ai_manager::run_assistant(
            self.db.connection(),
            &self.manuscript,
            gate,
            AssistantRequest {
                profile_id,
                task,
                prompt,
                limit,
                context_profile_id,
            },
        )
    }

    pub fn reader_bookmarks(&self, profile_id: &str) -> Result<Vec<ReaderBookmarkView>> {
        reader::list_bookmarks(self.db.connection(), profile_id)
    }

    pub fn add_reader_bookmark(
        &self,
        profile_id: &str,
        document_id: &str,
        label: Option<&str>,
    ) -> Result<ReaderBookmarkView> {
        reader::add_bookmark(self.db.connection(), profile_id, document_id, label)
    }

    pub fn delete_reader_bookmark(&self, bookmark_id: &str) -> Result<()> {
        reader::delete_bookmark(self.db.connection(), bookmark_id)
    }

    pub fn reader_annotations(&self, profile_id: &str) -> Result<Vec<ReaderAnnotationView>> {
        reader::list_annotations(self.db.connection(), profile_id)
    }

    pub fn add_reader_annotation(
        &self,
        profile_id: &str,
        document_id: &str,
        quote: Option<&str>,
        note: &str,
    ) -> Result<ReaderAnnotationView> {
        reader::add_annotation(self.db.connection(), profile_id, document_id, quote, note)
    }

    pub fn delete_reader_annotation(&self, annotation_id: &str) -> Result<()> {
        reader::delete_annotation(self.db.connection(), annotation_id)
    }

    pub fn reader_export_markdown(&self, profile_id: &str) -> Result<String> {
        reader::export_markdown(self.db.connection(), &self.manuscript, profile_id)
    }

    pub fn reader_search(
        &self,
        profile_id: &str,
        query: &str,
        limit: usize,
    ) -> Result<ReaderSearchResults> {
        reader::reader_search(
            self.db.connection(),
            &self.manuscript,
            profile_id,
            query,
            limit,
        )
    }

    pub fn search(&self, query: &str, limit: usize) -> Result<SearchResults> {
        let mut results = index::search(self.db.connection(), query, limit)?;
        results.files = self.search_files(query, limit)?;
        results.total += results.files.len();
        Ok(results)
    }

    fn search_files(&self, query: &str, limit: usize) -> Result<Vec<index::FileSearchHit>> {
        let terms: Vec<String> = query
            .split_whitespace()
            .map(|term| term.trim_matches('"').to_lowercase())
            .filter(|term| !term.is_empty())
            .collect();
        if terms.is_empty() {
            return Ok(Vec::new());
        }
        let mut hits = Vec::new();
        for (directory, kind) in [
            (self.root.join("research"), "research"),
            (self.root.join("assets"), "attachment"),
            (self.root.join("attachments"), "attachment"),
        ] {
            if !directory.is_dir() {
                continue;
            }
            for entry in walk_files(&directory) {
                let Ok(path) = entry else { continue };
                if hits.len() >= limit {
                    return Ok(hits);
                }
                let mut content = String::new();
                let Ok(mut file) = std::fs::File::open(&path) else {
                    continue;
                };
                if file
                    .by_ref()
                    .take(MAX_SEARCH_FILE_BYTES)
                    .read_to_string(&mut content)
                    .is_err()
                {
                    continue;
                }
                let lower = content.to_lowercase();
                if !terms.iter().all(|term| lower.contains(term)) {
                    continue;
                }
                let relative = path
                    .strip_prefix(&self.root)
                    .map(|value| value.to_string_lossy().replace('\\', "/"))
                    .unwrap_or_else(|_| path.to_string_lossy().to_string());
                let title = path
                    .file_name()
                    .map(|name| name.to_string_lossy().to_string())
                    .unwrap_or_else(|| relative.clone());
                let position = terms.first().and_then(|term| lower.find(term)).unwrap_or(0);
                let start = content[..position]
                    .char_indices()
                    .rev()
                    .nth(80)
                    .map(|(index, _)| index)
                    .unwrap_or(0);
                let snippet: String = content[start..]
                    .chars()
                    .take(220)
                    .collect::<String>()
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ");
                hits.push(index::FileSearchHit {
                    title,
                    path: relative,
                    snippet,
                    kind: kind.to_string(),
                });
            }
        }
        Ok(hits)
    }

    pub fn mentions(&self, entity_id: &str) -> Result<Vec<MentionView>> {
        mentions::list_mentions(self.db.connection(), entity_id)
    }

    pub fn set_mention_status(&self, mention_id: &str, status: &str) -> Result<MentionView> {
        mentions::set_status(self.db.connection(), mention_id, status)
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
                mentions::rebuild_document(self.db.connection(), &document.id)?;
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

    pub fn language_check(&self) -> Result<Vec<crate::language::LanguageIssueView>> {
        crate::language::check_manuscript(&self.manuscript)
    }

    pub fn integrity(&self) -> IntegrityReport {
        let scan = self.manuscript.scan();
        integrity::check(&scan, &self.db)
    }

    pub fn entity_types(&self) -> Result<Vec<EntityType>> {
        wiki::list_entity_types(self.db.connection())
    }

    pub fn create_entity_type(&self, input: &NewEntityTypeInput) -> Result<EntityType> {
        wiki::create_entity_type(self.db.connection(), input)
    }

    pub fn update_entity_type(
        &self,
        type_id: &str,
        input: &UpdateEntityTypeInput,
    ) -> Result<EntityType> {
        wiki::update_entity_type(self.db.connection(), type_id, input)
    }

    pub fn create_entity_field(&self, type_id: &str, input: &NewFieldInput) -> Result<EntityType> {
        wiki::create_entity_field(self.db.connection(), type_id, input)
    }

    pub fn update_entity_field(
        &self,
        type_id: &str,
        field_id: &str,
        input: &NewFieldInput,
    ) -> Result<EntityType> {
        wiki::update_entity_field(self.db.connection(), type_id, field_id, input)
    }

    pub fn delete_entity(&self, entity_id: &str) -> Result<()> {
        self.delete_entity_with_options(entity_id, &wiki::DeleteEntityOptions::default())
    }

    pub fn delete_entity_with_options(
        &self,
        entity_id: &str,
        options: &wiki::DeleteEntityOptions,
    ) -> Result<()> {
        let policy = options.link_policy.as_deref().unwrap_or("keep");
        if !matches!(policy, "keep" | "remove" | "replace") {
            return Err(IstoryaError::invalid_input("unknown entity link policy"));
        }
        let replacement = if policy == "replace" {
            let replacement_id = options
                .replacement_entity_id
                .as_deref()
                .ok_or_else(|| IstoryaError::invalid_input("replacement entity is required"))?;
            if replacement_id == entity_id {
                return Err(IstoryaError::invalid_input(
                    "replacement entity must differ from the deleted entity",
                ));
            }
            Some(wiki::get_entity(self.db.connection(), replacement_id)?)
        } else {
            None
        };
        let archived = wiki::get_entity(self.db.connection(), entity_id)?;
        crate::archive::add(self, "entity", &archived.name, &archived)?;
        if policy != "keep" {
            let scan = self.manuscript.scan();
            let mut document_ids = Vec::new();
            for book in &scan.books {
                document_ids.push(book.id.clone());
                for chapter in &book.chapters {
                    document_ids.push(chapter.id.clone());
                    for scene in &chapter.scenes {
                        document_ids.push(scene.id.clone());
                    }
                }
            }
            for document_id in document_ids {
                let document = self.read_document(&document_id)?;
                let rewritten = rewrite_entity_links(
                    &document.content,
                    entity_id,
                    policy,
                    replacement.as_ref().map(|entity| entity.name.as_str()),
                    replacement.as_ref().map(|entity| entity.id.as_str()),
                );
                if rewritten != document.content {
                    self.save_document(&document_id, &rewritten, false)?;
                }
            }
        }
        wiki::delete_entity(self.db.connection(), entity_id)
    }

    pub fn delete_entity_field(&self, type_id: &str, field_id: &str) -> Result<EntityType> {
        wiki::delete_entity_field(self.db.connection(), type_id, field_id)
    }

    pub fn entities(&self, type_id: Option<&str>) -> Result<Vec<EntitySummary>> {
        wiki::list_entities(self.db.connection(), type_id)
    }

    pub fn entity(&self, entity_id: &str) -> Result<EntityDetail> {
        wiki::get_entity(self.db.connection(), entity_id)
    }

    pub fn create_entity(&self, input: &NewEntityInput) -> Result<EntityDetail> {
        wiki::create_entity(self.db.connection(), input)
    }

    pub fn update_entity(
        &self,
        entity_id: &str,
        input: &UpdateEntityInput,
    ) -> Result<EntityDetail> {
        wiki::update_entity(self.db.connection(), entity_id, input)
    }

    pub fn relationships(&self, entity_id: Option<&str>) -> Result<Vec<RelationshipView>> {
        wiki::list_relationships(self.db.connection(), entity_id)
    }

    pub fn create_relationship(&self, input: &NewRelationshipInput) -> Result<RelationshipView> {
        wiki::create_relationship(self.db.connection(), input)
    }

    pub fn update_relationship(
        &self,
        relationship_id: &str,
        input: &UpdateRelationshipInput,
    ) -> Result<RelationshipView> {
        wiki::update_relationship(self.db.connection(), relationship_id, input)
    }

    pub fn delete_relationship(&self, relationship_id: &str) -> Result<()> {
        if let Some(relationship) = self
            .relationships(None)?
            .into_iter()
            .find(|relationship| relationship.id == relationship_id)
        {
            crate::archive::add(
                self,
                "relationship",
                &format!("{} → {}", relationship.from_name, relationship.to_name),
                &relationship,
            )?;
        }
        wiki::delete_relationship(self.db.connection(), relationship_id)
    }

    pub fn search_wiki(&self, query: &str, limit: usize) -> Result<WikiSearchResults> {
        wiki::search(self.db.connection(), query, limit)
    }

    pub fn create_entity_reference(
        &self,
        input: &NewEntityReferenceInput,
    ) -> Result<EntityReferenceView> {
        wiki::create_reference(self.db.connection(), input)
    }

    pub fn delete_entity_reference(&self, reference_id: &str) -> Result<()> {
        wiki::delete_reference(self.db.connection(), reference_id)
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
        if entry.file_name().to_string_lossy().starts_with('.')
            || !path.is_dir()
            || !path.join(MANIFEST_FILE).is_file()
        {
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
            let Ok(file_type) = entry.file_type() else {
                continue;
            };
            if file_type.is_symlink() {
                continue;
            }
            let path = entry.path();
            if file_type.is_dir() {
                stack.push(path);
                continue;
            }
            if !file_type.is_file()
                || path.extension().and_then(|value| value.to_str()) != Some("md")
            {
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

fn rewrite_entity_links(
    content: &str,
    entity_id: &str,
    policy: &str,
    replacement_name: Option<&str>,
    replacement_id: Option<&str>,
) -> String {
    let needle = format!("](istorya://entity/{entity_id})");
    let mut output = String::with_capacity(content.len());
    let mut cursor = 0;
    while let Some(offset) = content[cursor..].find(&needle) {
        let position = cursor + offset;
        let Some(label_start) = content[..position].rfind('[') else {
            output.push_str(&content[cursor..position + needle.len()]);
            cursor = position + needle.len();
            continue;
        };
        let label = &content[label_start + 1..position];
        output.push_str(&content[cursor..label_start]);
        match policy {
            "remove" => output.push_str(label),
            "replace" => {
                let name = replacement_name.unwrap_or(label).replace(']', "\\]");
                let id = replacement_id.unwrap_or(entity_id);
                output.push_str(&format!("[{name}](istorya://entity/{id})"));
            }
            _ => output.push_str(&content[label_start..position + needle.len()]),
        }
        cursor = position + needle.len();
    }
    output.push_str(&content[cursor..]);
    output
}

fn walk_files(root: &Path) -> Vec<std::result::Result<PathBuf, std::io::Error>> {
    let mut files = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(directory) = stack.pop() {
        let entries = match std::fs::read_dir(&directory) {
            Ok(entries) => entries,
            Err(error) => {
                files.push(Err(error));
                continue;
            }
        };
        for entry in entries {
            match entry {
                Ok(entry) => {
                    let Ok(file_type) = entry.file_type() else {
                        continue;
                    };
                    if file_type.is_symlink() {
                        continue;
                    }
                    let path = entry.path();
                    if file_type.is_dir() {
                        stack.push(path);
                    } else if file_type.is_file() {
                        files.push(Ok(path));
                    }
                }
                Err(error) => files.push(Err(error)),
            }
        }
    }
    files.sort_by(|left, right| left.as_ref().ok().cmp(&right.as_ref().ok()));
    files
}
