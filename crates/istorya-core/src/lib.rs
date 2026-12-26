//! Istorya core. All file system and database access for the application lives
//! here so the Tauri shell stays a thin command layer.

pub mod ai;
pub mod ai_eval;
pub mod ai_manager;
pub mod archive;
pub mod attribution;
pub mod backup;
pub mod db;
pub mod error;
pub mod graph;
pub mod index;
pub mod integrity;
pub mod language;
pub mod manuscript;
pub mod map;
pub mod mentions;
pub mod paths;
pub mod portable;
pub mod project;
pub mod reader;
pub mod recovery;
pub mod settings;
pub mod sync;
pub mod updater;
pub mod versions;
pub mod wiki;
