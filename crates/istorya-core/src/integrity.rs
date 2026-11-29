use crate::db::ProjectDb;
use crate::manuscript::ScanResult;
use chrono::{DateTime, Utc};
use serde::Serialize;
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntegrityIssue {
    pub severity: String,
    pub code: String,
    pub message: String,
    pub path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntegrityReport {
    pub ok: bool,
    pub checked_at: DateTime<Utc>,
    pub issues: Vec<IntegrityIssue>,
    pub db_ok: bool,
    pub schema_version: i64,
}

/// Combine manuscript scan issues, duplicate ID checks, and SQLite result into
/// one report. Errors block a clean open; warnings are recoverable.
pub fn check(scan: &ScanResult, db: &ProjectDb) -> IntegrityReport {
    let mut issues = Vec::new();

    for issue in &scan.issues {
        issues.push(IntegrityIssue {
            severity: "warning".into(),
            code: "manuscript".into(),
            message: issue.message.clone(),
            path: Some(issue.path.clone()),
        });
    }

    let mut seen = HashSet::new();
    for book in &scan.books {
        if !seen.insert(book.id.clone()) {
            issues.push(IntegrityIssue {
                severity: "error".into(),
                code: "duplicate_id".into(),
                message: format!("document id {} appears more than once", book.id),
                path: Some(book.path.clone()),
            });
        }
        for chapter in &book.chapters {
            if !seen.insert(chapter.id.clone()) {
                issues.push(IntegrityIssue {
                    severity: "error".into(),
                    code: "duplicate_id".into(),
                    message: format!("document id {} appears more than once", chapter.id),
                    path: Some(chapter.path.clone()),
                });
            }
            for scene in &chapter.scenes {
                if !seen.insert(scene.id.clone()) {
                    issues.push(IntegrityIssue {
                        severity: "error".into(),
                        code: "duplicate_id".into(),
                        message: format!("document id {} appears more than once", scene.id),
                        path: Some(scene.path.clone()),
                    });
                }
            }
        }
    }

    let (db_ok, schema_version) = match db.integrity() {
        Ok(result) => {
            for message in &result.messages {
                issues.push(IntegrityIssue {
                    severity: "error".into(),
                    code: "database".into(),
                    message: message.clone(),
                    path: None,
                });
            }
            (
                result.ok,
                db.schema_version().unwrap_or(crate::db::SCHEMA_VERSION),
            )
        }
        Err(error) => {
            issues.push(IntegrityIssue {
                severity: "error".into(),
                code: "database".into(),
                message: error.message,
                path: None,
            });
            (false, 0)
        }
    };

    IntegrityReport {
        ok: issues.iter().all(|issue| issue.severity != "error"),
        checked_at: Utc::now(),
        issues,
        db_ok,
        schema_version,
    }
}
