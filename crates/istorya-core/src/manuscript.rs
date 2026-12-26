use crate::error::{IstoryaError, Result};
use crate::paths::{atomic_write, resolve, to_slash};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const MANUSCRIPT_DIR: &str = "manuscript";
pub const BOOKS_DIR: &str = "books";
pub const MAX_TITLE_CHARS: usize = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DocType {
    Book,
    Chapter,
    Scene,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub id: String,
    pub doc_type: DocType,
    pub title: String,
    pub order: i64,
    pub status: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub path: String,
    pub content: String,
    pub word_count: u32,
    pub char_count: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneNode {
    pub id: String,
    pub title: String,
    pub order: i64,
    pub path: String,
    pub word_count: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterNode {
    pub id: String,
    pub title: String,
    pub order: i64,
    pub path: String,
    pub word_count: u32,
    pub scenes: Vec<SceneNode>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BookNode {
    pub id: String,
    pub title: String,
    pub order: i64,
    pub path: String,
    pub word_count: u32,
    pub chapters: Vec<ChapterNode>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanIssue {
    pub path: String,
    pub message: String,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub books: Vec<BookNode>,
    pub issues: Vec<ScanIssue>,
}

impl ScanResult {
    pub fn total_words(&self) -> u32 {
        self.books
            .iter()
            .flat_map(|book| book.chapters.iter())
            .map(|chapter| {
                chapter.word_count
                    + chapter
                        .scenes
                        .iter()
                        .map(|scene| scene.word_count)
                        .sum::<u32>()
            })
            .sum()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct FrontMatter {
    id: String,
    #[serde(rename = "type")]
    doc_type: DocType,
    title: String,
    order: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    status: Option<String>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

pub struct Manuscript {
    root: PathBuf,
}

impl Manuscript {
    pub fn new(project_root: impl Into<PathBuf>) -> Self {
        Self {
            root: project_root.into(),
        }
    }

    fn books_dir(&self) -> PathBuf {
        self.root.join(MANUSCRIPT_DIR).join(BOOKS_DIR)
    }

    fn rel_of(&self, path: &Path) -> String {
        path.strip_prefix(&self.root)
            .map(to_slash)
            .unwrap_or_else(|_| to_slash(path))
    }

    pub fn ensure_dirs(&self) -> Result<()> {
        std::fs::create_dir_all(self.books_dir())?;
        Ok(())
    }

    pub fn scan(&self) -> ScanResult {
        let mut result = ScanResult::default();
        let dir = self.books_dir();
        let entries = match std::fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(error) => {
                result.issues.push(ScanIssue {
                    path: to_slash(&dir),
                    message: format!("cannot read manuscript folder: {error}"),
                });
                return result;
            }
        };

        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            if let Some(book) = self.scan_book(&path, &mut result.issues) {
                result.books.push(book);
            }
        }

        result
            .books
            .sort_by(|a, b| a.order.cmp(&b.order).then(a.title.cmp(&b.title)));
        for book in &mut result.books {
            book.chapters
                .sort_by(|a, b| a.order.cmp(&b.order).then(a.title.cmp(&b.title)));
            for chapter in &mut book.chapters {
                chapter
                    .scenes
                    .sort_by(|a, b| a.order.cmp(&b.order).then(a.title.cmp(&b.title)));
            }
        }
        result
    }

    fn scan_book(&self, book_dir: &Path, issues: &mut Vec<ScanIssue>) -> Option<BookNode> {
        let book_dir_name = book_dir.file_name()?.to_str()?.to_string();
        let book_id = match parse_id(&book_dir_name) {
            Ok(id) => id,
            Err(error) => {
                issues.push(ScanIssue {
                    path: self.rel_of(book_dir),
                    message: error.message,
                });
                return None;
            }
        };
        let book_file = book_dir.join("book.md");
        let book_rel = self.rel_of(&book_file);
        let book_doc = match parse_document(&book_file, &book_rel, DocType::Book) {
            Ok(document) => document,
            Err(message) => {
                issues.push(ScanIssue {
                    path: book_rel,
                    message,
                });
                return None;
            }
        };
        if let Err(issue) = ensure_id_matches(&book_doc, &book_id, &book_file) {
            issues.push(issue);
            return None;
        }

        let mut chapters = Vec::new();
        let chapters_dir = book_dir.join("chapters");
        if chapters_dir.is_dir() {
            match std::fs::read_dir(&chapters_dir) {
                Ok(entries) => {
                    for entry in entries.flatten() {
                        let chapter_dir = entry.path();
                        if !chapter_dir.is_dir() {
                            continue;
                        }
                        if let Some(chapter) = self.scan_chapter(&chapter_dir, issues) {
                            chapters.push(chapter);
                        }
                    }
                }
                Err(error) => issues.push(ScanIssue {
                    path: self.rel_of(&chapters_dir),
                    message: format!("cannot read chapters: {error}"),
                }),
            }
        } else if chapters_dir.exists() {
            issues.push(ScanIssue {
                path: self.rel_of(&chapters_dir),
                message: "chapters path is not a folder".into(),
            });
        }

        Some(BookNode {
            id: book_doc.id,
            title: book_doc.title,
            order: book_doc.order,
            path: book_doc.path,
            word_count: book_doc.word_count,
            chapters,
        })
    }

    fn scan_chapter(&self, chapter_dir: &Path, issues: &mut Vec<ScanIssue>) -> Option<ChapterNode> {
        let chapter_dir_name = chapter_dir.file_name()?.to_str()?.to_string();
        let chapter_id = match parse_id(&chapter_dir_name) {
            Ok(id) => id,
            Err(error) => {
                issues.push(ScanIssue {
                    path: self.rel_of(chapter_dir),
                    message: error.message,
                });
                return None;
            }
        };
        let chapter_file = chapter_dir.join("chapter.md");
        let chapter_rel = self.rel_of(&chapter_file);
        let chapter_doc = match parse_document(&chapter_file, &chapter_rel, DocType::Chapter) {
            Ok(document) => document,
            Err(message) => {
                issues.push(ScanIssue {
                    path: chapter_rel,
                    message,
                });
                return None;
            }
        };
        if let Err(issue) = ensure_id_matches(&chapter_doc, &chapter_id, &chapter_file) {
            issues.push(issue);
            return None;
        }

        let mut scenes = Vec::new();
        let scenes_dir = chapter_dir.join("scenes");
        if scenes_dir.is_dir() {
            match std::fs::read_dir(&scenes_dir) {
                Ok(entries) => {
                    for entry in entries.flatten() {
                        let scene_file = entry.path();
                        if scene_file.extension().and_then(|value| value.to_str()) != Some("md") {
                            continue;
                        }
                        let stem = match scene_file.file_stem().and_then(|value| value.to_str()) {
                            Some(stem) => stem.to_string(),
                            None => continue,
                        };
                        let scene_id = match parse_id(&stem) {
                            Ok(id) => id,
                            Err(error) => {
                                issues.push(ScanIssue {
                                    path: self.rel_of(&scene_file),
                                    message: error.message,
                                });
                                continue;
                            }
                        };
                        let scene_rel = self.rel_of(&scene_file);
                        let scene_doc =
                            match parse_document(&scene_file, &scene_rel, DocType::Scene) {
                                Ok(document) => document,
                                Err(message) => {
                                    issues.push(ScanIssue {
                                        path: scene_rel,
                                        message,
                                    });
                                    continue;
                                }
                            };
                        if let Err(issue) = ensure_id_matches(&scene_doc, &scene_id, &scene_file) {
                            issues.push(issue);
                            continue;
                        }
                        scenes.push(SceneNode {
                            id: scene_doc.id,
                            title: scene_doc.title,
                            order: scene_doc.order,
                            path: scene_doc.path,
                            word_count: scene_doc.word_count,
                        });
                    }
                }
                Err(error) => issues.push(ScanIssue {
                    path: self.rel_of(&scenes_dir),
                    message: format!("cannot read scenes: {error}"),
                }),
            }
        }

        Some(ChapterNode {
            id: chapter_doc.id,
            title: chapter_doc.title,
            order: chapter_doc.order,
            path: chapter_doc.path,
            word_count: chapter_doc.word_count,
            scenes,
        })
    }

    pub fn read(&self, document_id: &str) -> Result<Document> {
        let (path, rel, doc_type) = self.find(document_id)?;
        parse_document(&path, &rel, doc_type).map_err(|message| {
            IstoryaError::invalid_project(format!("{message} (document {document_id})"))
        })
    }

    /// Read a document from a project-relative path without rescanning the
    /// manuscript. Used by the indexer after a tree scan.
    pub fn read_relative(&self, rel: &str, doc_type: DocType) -> Result<Document> {
        let path = resolve(&self.root, Path::new(rel))?;
        parse_document(&path, rel, doc_type).map_err(IstoryaError::invalid_project)
    }

    /// Locate a document by ID. Returns its absolute path, project-relative path,
    /// and type.
    pub fn find(&self, document_id: &str) -> Result<(PathBuf, String, DocType)> {
        let wanted = parse_id(document_id)?;
        let scan = self.scan();
        for book in &scan.books {
            if book.id == wanted {
                return self.locate(&book.path, DocType::Book);
            }
            for chapter in &book.chapters {
                if chapter.id == wanted {
                    return self.locate(&chapter.path, DocType::Chapter);
                }
                for scene in &chapter.scenes {
                    if scene.id == wanted {
                        return self.locate(&scene.path, DocType::Scene);
                    }
                }
            }
        }
        Err(IstoryaError::not_found(format!(
            "document {document_id} is not in this project"
        )))
    }

    fn locate(&self, rel: &str, doc_type: DocType) -> Result<(PathBuf, String, DocType)> {
        let path = resolve(&self.root, Path::new(rel))?;
        Ok((path, rel.to_string(), doc_type))
    }

    pub fn write(&self, document_id: &str, content: &str) -> Result<Document> {
        let mut document = self.read(document_id)?;
        document.content = content.to_string();
        document.word_count = count_words(content);
        document.char_count = count_chars(content);
        document.updated_at = Utc::now();
        let path = resolve(&self.root, Path::new(&document.path))?;
        atomic_write(&path, render_document(&document)?.as_bytes())?;
        Ok(document)
    }

    pub fn write_status(&self, document_id: &str, status: Option<&str>) -> Result<Document> {
        let mut document = self.read(document_id)?;
        let status = status.map(str::trim).filter(|value| !value.is_empty());
        if let Some(value) = status {
            if value.chars().count() > 80 {
                return Err(IstoryaError::invalid_input("status is too long"));
            }
        }
        document.status = status.map(str::to_string);
        document.updated_at = Utc::now();
        let path = resolve(&self.root, Path::new(&document.path))?;
        atomic_write(&path, render_document(&document)?.as_bytes())?;
        Ok(document)
    }

    pub fn create_book(&self, title: &str, order: Option<i64>) -> Result<Document> {
        let title = validate_title(title)?;
        let scan = self.scan();
        let order = order.unwrap_or_else(|| next_order(scan.books.iter().map(|book| book.order)));
        let id = Uuid::new_v4().to_string();
        let rel = format!("{MANUSCRIPT_DIR}/{BOOKS_DIR}/{id}/book.md");
        let now = Utc::now();
        let document = Document {
            id,
            doc_type: DocType::Book,
            title,
            order,
            status: None,
            created_at: now,
            updated_at: now,
            path: rel,
            content: String::new(),
            word_count: 0,
            char_count: 0,
        };
        self.write_new(&document)?;
        Ok(document)
    }

    pub fn create_chapter(
        &self,
        book_id: &str,
        title: &str,
        order: Option<i64>,
    ) -> Result<Document> {
        let title = validate_title(title)?;
        let book = self.read(book_id)?;
        if book.doc_type != DocType::Book {
            return Err(IstoryaError::invalid_input(format!(
                "{book_id} is not a book"
            )));
        }
        let scan = self.scan();
        let order = order.unwrap_or_else(|| {
            let orders = scan
                .books
                .iter()
                .find(|node| node.id == book_id)
                .map(|node| node.chapters.iter().map(|chapter| chapter.order));
            next_order(orders.into_iter().flatten())
        });
        let id = Uuid::new_v4().to_string();
        let rel = format!("{MANUSCRIPT_DIR}/{BOOKS_DIR}/{book_id}/chapters/{id}/chapter.md");
        let now = Utc::now();
        let document = Document {
            id,
            doc_type: DocType::Chapter,
            title,
            order,
            status: None,
            created_at: now,
            updated_at: now,
            path: rel,
            content: String::new(),
            word_count: 0,
            char_count: 0,
        };
        self.write_new(&document)?;
        Ok(document)
    }

    pub fn create_scene(
        &self,
        chapter_id: &str,
        title: &str,
        order: Option<i64>,
    ) -> Result<Document> {
        let title = validate_title(title)?;
        let chapter = self.read(chapter_id)?;
        if chapter.doc_type != DocType::Chapter {
            return Err(IstoryaError::invalid_input(format!(
                "{chapter_id} is not a chapter"
            )));
        }
        let scan = self.scan();
        let order = order.unwrap_or_else(|| {
            let orders = scan
                .books
                .iter()
                .flat_map(|book| book.chapters.iter())
                .find(|node| node.id == chapter_id)
                .map(|node| node.scenes.iter().map(|scene| scene.order));
            next_order(orders.into_iter().flatten())
        });
        let id = Uuid::new_v4().to_string();
        let chapter_dir = Path::new(&chapter.path)
            .parent()
            .ok_or_else(|| IstoryaError::invalid_project("chapter path has no folder"))?;
        let rel = format!("{}/scenes/{id}.md", to_slash(chapter_dir));
        let now = Utc::now();
        let document = Document {
            id,
            doc_type: DocType::Scene,
            title,
            order,
            status: None,
            created_at: now,
            updated_at: now,
            path: rel,
            content: String::new(),
            word_count: 0,
            char_count: 0,
        };
        self.write_new(&document)?;
        Ok(document)
    }

    fn write_new(&self, document: &Document) -> Result<()> {
        let path = resolve(&self.root, Path::new(&document.path))?;
        atomic_write(&path, render_document(document)?.as_bytes())
    }
}

fn parse_id(value: &str) -> Result<String> {
    Uuid::parse_str(value)
        .map(|id| id.to_string())
        .map_err(|_| IstoryaError::invalid_project(format!("\"{value}\" is not a UUID")))
}

fn ensure_id_matches(
    document: &Document,
    expected: &str,
    path: &Path,
) -> std::result::Result<(), ScanIssue> {
    if document.id == expected {
        Ok(())
    } else {
        Err(ScanIssue {
            path: to_slash(path),
            message: format!(
                "front matter id {} does not match the file name id {expected}",
                document.id
            ),
        })
    }
}

fn validate_title(title: &str) -> Result<String> {
    let title = title.trim();
    if title.is_empty() {
        return Err(IstoryaError::invalid_input("title cannot be empty"));
    }
    if title.chars().count() > MAX_TITLE_CHARS {
        return Err(IstoryaError::invalid_input(format!(
            "title cannot exceed {MAX_TITLE_CHARS} characters"
        )));
    }
    if title.contains(['\n', '\r']) {
        return Err(IstoryaError::invalid_input(
            "title cannot contain line breaks",
        ));
    }
    Ok(title.to_string())
}

fn next_order(orders: impl Iterator<Item = i64>) -> i64 {
    orders.max().map(|value| value + 1).unwrap_or(1)
}

pub fn count_words(content: &str) -> u32 {
    content.split_whitespace().count() as u32
}

pub fn count_chars(content: &str) -> u32 {
    content.chars().count() as u32
}

fn split_front_matter(text: &str) -> Option<(&str, &str)> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut lines = text.split_inclusive('\n');
    let first = lines.next()?;
    if first.trim_end() != "---" {
        return None;
    }
    let yaml_start = first.len();
    let mut offset = yaml_start;
    for line in lines {
        if line.trim_end() == "---" {
            let yaml = &text[yaml_start..offset];
            let body = &text[offset + line.len()..];
            return Some((yaml, body));
        }
        offset += line.len();
    }
    None
}

fn parse_document(
    path: &Path,
    rel: &str,
    expected: DocType,
) -> std::result::Result<Document, String> {
    let text = std::fs::read_to_string(path)
        .map_err(|error| format!("cannot read {:?}: {error}", path))?;
    let (yaml, body) = split_front_matter(&text)
        .ok_or_else(|| format!("{:?} has no YAML front matter block", path))?;
    let front: FrontMatter = serde_yaml_ng::from_str(yaml)
        .map_err(|error| format!("{:?} has invalid front matter: {error}", path))?;
    if front.doc_type != expected {
        return Err(format!(
            "{:?} declares type {:?}, expected {:?}",
            path, front.doc_type, expected
        ));
    }
    let id = Uuid::parse_str(&front.id)
        .map_err(|_| format!("{:?} front matter id is not a UUID", path))?
        .to_string();
    let title = front.title.trim().to_string();
    if title.is_empty() || title.chars().count() > MAX_TITLE_CHARS {
        return Err(format!("{:?} has an invalid title", path));
    }
    if front.order < 0 {
        return Err(format!("{:?} has a negative order", path));
    }
    Ok(Document {
        id,
        doc_type: front.doc_type,
        title,
        order: front.order,
        status: front.status,
        created_at: front.created_at,
        updated_at: front.updated_at,
        path: rel.to_string(),
        content: body.to_string(),
        word_count: count_words(body),
        char_count: count_chars(body),
    })
}

fn render_document(document: &Document) -> Result<String> {
    let front = FrontMatter {
        id: document.id.clone(),
        doc_type: document.doc_type,
        title: document.title.clone(),
        order: document.order,
        status: document.status.clone(),
        created_at: document.created_at,
        updated_at: document.updated_at,
    };
    let mut yaml = serde_yaml_ng::to_string(&front)?;
    if !yaml.ends_with('\n') {
        yaml.push('\n');
    }
    Ok(format!("---\n{yaml}---\n{}", document.content))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_front_matter_with_and_without_bom() {
        let text = "---\nid: x\n---\nbody\n";
        let (yaml, body) = split_front_matter(text).unwrap();
        assert_eq!(yaml, "id: x\n");
        assert_eq!(body, "body\n");

        let text = "\u{feff}---\r\nid: x\r\n---\r\nbody";
        let (yaml, body) = split_front_matter(text).unwrap();
        assert_eq!(yaml.trim_end(), "id: x");
        assert_eq!(body, "body");
    }

    #[test]
    fn rejects_missing_front_matter() {
        assert!(split_front_matter("# no front matter").is_none());
        assert!(split_front_matter("---\nunclosed").is_none());
    }

    #[test]
    fn word_count_uses_whitespace() {
        assert_eq!(count_words("one two\nthree"), 3);
        assert_eq!(count_words("   "), 0);
    }
}
