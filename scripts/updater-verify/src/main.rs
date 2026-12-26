use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use base64::Engine;
use minisign_verify::{PublicKey, Signature};
use semver::Version;
use serde::Deserialize;

#[derive(Deserialize)]
struct Platform {
    url: String,
    signature: String,
}

#[derive(Deserialize)]
struct Manifest {
    version: String,
    platforms: HashMap<String, Platform>,
}

fn decode_base64(value: &str, label: &str) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(value)
        .map_err(|error| format!("{label} is not valid base64: {error}"))?;
    String::from_utf8(bytes).map_err(|error| format!("{label} is not UTF-8: {error}"))
}

fn asset_name(url: &str) -> Result<&str, String> {
    let without_query = url.split(['?', '#']).next().unwrap_or(url);
    without_query
        .rsplit('/')
        .next()
        .filter(|name| !name.is_empty())
        .ok_or_else(|| format!("update URL has no asset file name: {url}"))
}

fn signed_version(signature: &Signature) -> Option<&str> {
    signature
        .trusted_comment()
        .split('\t')
        .find_map(|field| field.strip_prefix("version:"))
}

fn version_matches(left: &str, right: &str) -> bool {
    match (
        Version::parse(left.trim_start_matches('v')),
        Version::parse(right.trim_start_matches('v')),
    ) {
        (Ok(left), Ok(right)) => left == right,
        _ => left == right,
    }
}

fn verify(manifest: &Manifest, pubkey: &str, assets: &Path) -> Result<(), String> {
    let key_text = decode_base64(pubkey, "updater public key")?;
    let public_key =
        PublicKey::decode(&key_text).map_err(|error| format!("invalid updater public key: {error}"))?;

    let platform_count = manifest.platforms.len();
    let has_windows = manifest
        .platforms
        .keys()
        .any(|target| target.starts_with("windows-"));
    let has_linux = manifest
        .platforms
        .keys()
        .any(|target| target.starts_with("linux-"));
    let darwin_count = manifest
        .platforms
        .keys()
        .filter(|target| target.starts_with("darwin-"))
        .count();
    if !has_windows || !has_linux || darwin_count < 2 || platform_count < 4 {
        return Err(format!(
            "latest.json platforms do not cover Windows, Linux, and both macOS targets: {platform_count} entries"
        ));
    }

    for (target, platform) in &manifest.platforms {
        let name = asset_name(&platform.url)?;
        let asset_path: PathBuf = assets.join(name);
        let bytes = fs::read(&asset_path)
            .map_err(|error| format!("cannot read update asset {}: {error}", asset_path.display()))?;
        let signature_text = decode_base64(&platform.signature, "update signature")?;
        let signature = Signature::decode(&signature_text)
            .map_err(|error| format!("{target} signature is malformed: {error}"))?;
        public_key
            .verify(&bytes, &signature, true)
            .map_err(|error| format!("{target} signature verification failed: {error}"))?;
        let Some(signed) = signed_version(&signature) else {
            return Err(format!(
                "{target} signature does not record a signed version"
            ));
        };
        if !version_matches(signed, &manifest.version) {
            return Err(format!(
                "{target} signature is for version {signed}, manifest announces {}",
                manifest.version
            ));
        }
        println!("verified {target}: {name} ({})", manifest.version);
    }
    Ok(())
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.len() < 3 || args.len() > 4 {
        eprintln!("usage: updater-verify <latest.json> <pubkey> <asset-dir> [previous-latest.json]");
        return ExitCode::from(2);
    }
    let manifest_path = Path::new(&args[0]);
    let manifest: Manifest = match fs::read_to_string(manifest_path)
        .map_err(|error| error.to_string())
        .and_then(|text| serde_json::from_str(&text).map_err(|error| error.to_string()))
    {
        Ok(manifest) => manifest,
        Err(error) => {
            eprintln!("cannot read {}: {error}", manifest_path.display());
            return ExitCode::from(1);
        }
    };
    if let Err(error) = Version::parse(manifest.version.trim_start_matches('v')) {
        eprintln!("latest.json version is not semver: {error}");
        return ExitCode::from(1);
    }
    if let Some(previous_path) = args.get(3) {
        let previous: Manifest = match fs::read_to_string(previous_path)
            .map_err(|error| error.to_string())
            .and_then(|text| serde_json::from_str(&text).map_err(|error| error.to_string()))
        {
            Ok(manifest) => manifest,
            Err(error) => {
                eprintln!("cannot read {previous_path}: {error}");
                return ExitCode::from(1);
            }
        };
        match (
            Version::parse(manifest.version.trim_start_matches('v')),
            Version::parse(previous.version.trim_start_matches('v')),
        ) {
            (Ok(next), Ok(current)) if next < current => {
                eprintln!(
                    "refusing channel downgrade: {} is older than published {}",
                    manifest.version, previous.version
                );
                return ExitCode::from(1);
            }
            _ => {}
        }
    }
    match verify(&manifest, &args[1], Path::new(&args[2])) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("updater manifest verification failed: {error}");
            ExitCode::from(1)
        }
    }
}
