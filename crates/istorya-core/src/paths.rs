use crate::error::{IstoryaError, Result};
use std::io::Write;
use std::path::{Component, Path, PathBuf};

/// Reject absolute paths, parent segments, prefixes, and empty paths.
pub fn validate_relative(rel: &Path) -> Result<()> {
    if rel.as_os_str().is_empty() {
        return Err(IstoryaError::unsafe_path("path is empty"));
    }
    for component in rel.components() {
        match component {
            Component::Normal(_) => {}
            Component::CurDir => {}
            Component::ParentDir => {
                return Err(IstoryaError::unsafe_path(format!(
                    "path {:?} contains a parent segment",
                    rel
                )));
            }
            Component::RootDir | Component::Prefix(_) => {
                return Err(IstoryaError::unsafe_path(format!(
                    "path {:?} is absolute",
                    rel
                )));
            }
        }
    }
    Ok(())
}

/// Resolve a project-relative path and prove it stays inside `root`, including
/// through symlinks where the target already exists.
pub fn resolve(root: &Path, rel: &Path) -> Result<PathBuf> {
    validate_relative(rel)?;
    let root = root
        .canonicalize()
        .map_err(|e| IstoryaError::invalid_project(format!("project root is unreadable: {e}")))?;
    let candidate = root.join(rel);
    if candidate.exists() {
        let real = candidate
            .canonicalize()
            .map_err(|e| IstoryaError::io(format!("cannot resolve {:?}: {e}", candidate)))?;
        if !real.starts_with(&root) {
            return Err(IstoryaError::unsafe_path(format!(
                "path {:?} resolves outside the project",
                rel
            )));
        }
        Ok(real)
    } else {
        let parent = candidate
            .parent()
            .ok_or_else(|| IstoryaError::unsafe_path("path has no parent"))?;
        let real_parent = parent
            .canonicalize()
            .unwrap_or_else(|_| parent.to_path_buf());
        if !real_parent.starts_with(&root) {
            return Err(IstoryaError::unsafe_path(format!(
                "path {:?} resolves outside the project",
                rel
            )));
        }
        Ok(candidate)
    }
}

/// Write bytes to a temporary file in the destination directory, flush it, then
/// rename it over the target.
pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<()> {
    let dir = path
        .parent()
        .ok_or_else(|| IstoryaError::io(format!("path {:?} has no parent", path)))?;
    std::fs::create_dir_all(dir)?;
    let mut tmp = tempfile::NamedTempFile::new_in(dir)
        .map_err(|e| IstoryaError::io(format!("cannot create temp file in {:?}: {e}", dir)))?;
    tmp.write_all(bytes)?;
    tmp.as_file().sync_all()?;
    tmp.persist(path)
        .map_err(|e| IstoryaError::io(format!("cannot replace {:?}: {}", path, e.error)))?;
    // Directory entry durability: best effort on Unix, ignored where unsupported.
    #[cfg(unix)]
    {
        if let Ok(dir_handle) = std::fs::File::open(dir) {
            let _ = dir_handle.sync_all();
        }
    }
    Ok(())
}

/// Relative path with forward slashes for storage and display.
pub fn to_slash(path: &Path) -> String {
    path.components()
        .filter_map(|c| match c {
            Component::Normal(part) => Some(part.to_string_lossy().into_owned()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("/")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_parent_and_absolute() {
        assert!(validate_relative(Path::new("../escape")).is_err());
        assert!(validate_relative(Path::new("/etc/passwd")).is_err());
        assert!(validate_relative(Path::new("a/../../b")).is_err());
        assert!(validate_relative(Path::new("a/b")).is_ok());
    }
}
