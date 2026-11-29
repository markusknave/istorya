//! Istorya core. All file system and database access for the application lives
//! here so the Tauri shell stays a thin command layer.

pub mod ai;
pub mod db;
pub mod error;
pub mod index;
pub mod integrity;
pub mod manuscript;
pub mod paths;
pub mod project;
pub mod recovery;
pub mod settings;
pub mod versions;
