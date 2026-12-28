use std::fs::File;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};

use chrono::Utc;
use zip::write::FileOptions;
use zip::{AesMode, CompressionMethod, ZipArchive, ZipWriter};

use crate::error::{IstoryaError, Result};
use crate::project::{MANIFEST_FILE, Project};

const MAX_ENTRY_BYTES: u64 = 512 * 1024 * 1024;
const MAX_ENTRIES: usize = 10_000;
const MAX_COMPRESSION_RATIO: u64 = 200;

fn archive_name(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

fn slug(value: &str) -> String {
    let mut text = String::new();
    let mut dash = false;
    for character in value.chars() {
        if character.is_ascii_alphanumeric() {
            text.push(character.to_ascii_lowercase());
            dash = false;
        } else if !dash && !text.is_empty() {
            text.push('-');
            dash = true;
        }
    }
    text.trim_matches('-').to_string()
}

fn add_tree<'key, 'name>(
    zip: &mut ZipWriter<File>,
    root: &Path,
    relative: &Path,
    options: FileOptions<'key, 'name, ()>,
) -> Result<()> {
    let directory = root.join(relative);
    if !directory.exists() {
        return Ok(());
    }
    for entry in std::fs::read_dir(&directory)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        if file_type.is_symlink() {
            continue;
        }
        let path = entry.path();
        let name = relative.join(entry.file_name());
        if file_type.is_dir() {
            add_tree(zip, root, &name, options)?;
        } else if file_type.is_file() {
            let mut file = File::open(&path)?;
            zip.start_file(archive_name(&name), options)
                .map_err(|error| IstoryaError::io(error.to_string()))?;
            std::io::copy(&mut file, zip)?;
        }
    }
    Ok(())
}

fn safe_path(name: &str) -> Result<PathBuf> {
    let path = Path::new(name);
    if path.components().any(|component| {
        matches!(
            component,
            Component::ParentDir | Component::RootDir | Component::Prefix(_)
        )
    }) {
        return Err(IstoryaError::invalid_input(
            "portable package contains an unsafe path",
        ));
    }
    Ok(path.to_path_buf())
}

impl Project {
    pub fn export_portable_package(&self, destination: Option<&Path>) -> Result<PathBuf> {
        self.export_portable_package_with_password(destination, None)
    }

    pub fn export_portable_package_with_password(
        &self,
        destination: Option<&Path>,
        password: Option<&str>,
    ) -> Result<PathBuf> {
        let target = match destination {
            Some(path) => {
                if path.is_dir() {
                    let name = format!(
                        "{}-{}.istorya.zip",
                        slug(&self.manifest().title),
                        Utc::now().format("%Y%m%dT%H%M%S")
                    );
                    path.join(name)
                } else {
                    path.to_path_buf()
                }
            }
            None => {
                let parent = self.root().parent().unwrap_or(Path::new("."));
                parent.join(format!(
                    "{}-{}.istorya.zip",
                    slug(&self.manifest().title),
                    Utc::now().format("%Y%m%dT%H%M%S")
                ))
            }
        };
        if target.exists() {
            return Err(IstoryaError::io(format!("{:?} already exists", target)));
        }
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let temporary = tempfile::tempdir()?;
        let database = self.db().backup_to(temporary.path())?;
        let password = password.map(str::trim).filter(|value| !value.is_empty());
        if let Some(password) = password {
            if password.chars().count() < 12 {
                return Err(IstoryaError::invalid_input(
                    "encrypted package password must be at least 12 characters",
                ));
            }
        }
        let plain = FileOptions::default().compression_method(CompressionMethod::Deflated);
        let options = match password {
            Some(password) => plain.with_aes_encryption(AesMode::Aes256, password),
            None => plain,
        };
        let mut zip = ZipWriter::new(File::create(&target)?);
        let manifest = self.root().join(MANIFEST_FILE);
        if manifest.exists() {
            zip.start_file(MANIFEST_FILE, options)
                .map_err(|error| IstoryaError::io(error.to_string()))?;
            std::io::copy(&mut File::open(&manifest)?, &mut zip)?;
        }
        let database_name = self.manifest().paths.database.clone();
        let mut file = File::open(&database)?;
        zip.start_file(&database_name, options)
            .map_err(|error| IstoryaError::io(error.to_string()))?;
        std::io::copy(&mut file, &mut zip)?;
        for directory in [
            &self.manifest().paths.manuscript,
            &self.manifest().paths.assets,
            "research",
            "notes",
            ".istorya/versions",
            ".istorya/recovery",
        ] {
            add_tree(&mut zip, self.root(), Path::new(directory), options)?;
        }
        zip.finish()
            .map_err(|error| IstoryaError::io(error.to_string()))?;
        Ok(target)
    }

    pub fn import_portable_package(archive: &Path, destination: &Path) -> Result<PathBuf> {
        Self::import_portable_package_with_password(archive, destination, None)
    }

    pub fn import_portable_package_with_password(
        archive: &Path,
        destination: &Path,
        password: Option<&str>,
    ) -> Result<PathBuf> {
        if destination.exists() {
            let mut entries = std::fs::read_dir(destination)?;
            if entries.next().is_some() {
                return Err(IstoryaError::invalid_project(
                    "import destination is not empty",
                ));
            }
        }
        std::fs::create_dir_all(destination)?;
        let mut zip = ZipArchive::new(File::open(archive)?)
            .map_err(|error| IstoryaError::invalid_project(error.to_string()))?;
        if zip.len() > MAX_ENTRIES {
            return Err(IstoryaError::invalid_project(
                "portable package has too many entries",
            ));
        }
        let mut declared_total = 0_u64;
        let mut total = 0_u64;
        let password = password.map(str::trim).filter(|value| !value.is_empty());
        for index in 0..zip.len() {
            let mut entry = match password {
                Some(password) => zip
                    .by_index_decrypt(index, password.as_bytes())
                    .map_err(|error| IstoryaError::invalid_project(error.to_string()))?,
                None => zip
                    .by_index(index)
                    .map_err(|error| IstoryaError::invalid_project(error.to_string()))?,
            };
            declared_total = declared_total.saturating_add(entry.size());
            if declared_total > MAX_ENTRY_BYTES {
                return Err(IstoryaError::invalid_project(
                    "portable package is too large",
                ));
            }
            let name = entry
                .name()
                .map_err(|error| IstoryaError::invalid_project(error.to_string()))?
                .to_string();
            let relative = safe_path(&name)?;
            let target = destination.join(&relative);
            if entry.is_dir() {
                std::fs::create_dir_all(&target)?;
                continue;
            }
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let compressed_size = entry.compressed_size();
            let mut output = File::create(&target)?;
            let mut buffer = [0_u8; 64 * 1024];
            let mut written = 0_u64;
            loop {
                let read = entry.read(&mut buffer)?;
                if read == 0 {
                    break;
                }
                written += read as u64;
                total += read as u64;
                if total > MAX_ENTRY_BYTES {
                    return Err(IstoryaError::invalid_project(
                        "portable package is too large",
                    ));
                }
                if written > 0
                    && compressed_size > 0
                    && written
                        > compressed_size
                            .saturating_mul(MAX_COMPRESSION_RATIO)
                            .saturating_add(1024 * 1024)
                {
                    return Err(IstoryaError::invalid_project(
                        "portable package entry has an unsafe compression ratio",
                    ));
                }
                output.write_all(&buffer[..read])?;
            }
        }
        if !destination.join(MANIFEST_FILE).exists() {
            return Err(IstoryaError::invalid_project(
                "portable package has no project manifest",
            ));
        }
        let project = Project::open(destination)?;
        Ok(project.root().to_path_buf())
    }
}
