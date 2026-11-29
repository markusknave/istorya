use serde::Serialize;
use std::fmt;

pub type Result<T, E = IstoryaError> = std::result::Result<T, E>;

pub mod codes {
    pub const IO: &str = "io";
    pub const DB: &str = "db";
    pub const INVALID_PROJECT: &str = "invalid_project";
    pub const UNSUPPORTED_FORMAT: &str = "unsupported_format_version";
    pub const NOT_FOUND: &str = "not_found";
    pub const AI_DISABLED: &str = "ai_disabled";
    pub const UNSAFE_PATH: &str = "unsafe_path";
    pub const INTEGRITY: &str = "integrity";
    pub const INVALID_INPUT: &str = "invalid_input";
    pub const SERIALIZATION: &str = "serialization";
}

/// Error returned by every core entry point. The code is stable; the message is
/// for the author and may change.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IstoryaError {
    pub code: String,
    pub message: String,
}

impl IstoryaError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
        }
    }

    pub fn io(message: impl Into<String>) -> Self {
        Self::new(codes::IO, message)
    }

    pub fn invalid_project(message: impl Into<String>) -> Self {
        Self::new(codes::INVALID_PROJECT, message)
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(codes::NOT_FOUND, message)
    }

    pub fn unsafe_path(message: impl Into<String>) -> Self {
        Self::new(codes::UNSAFE_PATH, message)
    }

    pub fn invalid_input(message: impl Into<String>) -> Self {
        Self::new(codes::INVALID_INPUT, message)
    }
}

impl fmt::Display for IstoryaError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for IstoryaError {}

impl From<std::io::Error> for IstoryaError {
    fn from(value: std::io::Error) -> Self {
        Self::new(codes::IO, value.to_string())
    }
}

impl From<rusqlite::Error> for IstoryaError {
    fn from(value: rusqlite::Error) -> Self {
        Self::new(codes::DB, value.to_string())
    }
}

impl From<serde_json::Error> for IstoryaError {
    fn from(value: serde_json::Error) -> Self {
        Self::new(codes::SERIALIZATION, value.to_string())
    }
}

impl From<serde_yaml_ng::Error> for IstoryaError {
    fn from(value: serde_yaml_ng::Error) -> Self {
        Self::new(codes::SERIALIZATION, value.to_string())
    }
}
