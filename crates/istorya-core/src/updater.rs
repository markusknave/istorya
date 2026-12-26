use serde::{Deserialize, Serialize};
use std::fmt;
use std::str::FromStr;

use crate::error::{IstoryaError, Result};

const RELEASES_BASE: &str = "https://github.com/markusknave/istorya/releases/download";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    #[default]
    Stable,
    Beta,
    Development,
}

impl UpdateChannel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stable => "stable",
            Self::Beta => "beta",
            Self::Development => "development",
        }
    }

    /// Rolling GitHub release tag that hosts the channel's latest updater manifest.
    pub fn release_tag(self) -> String {
        format!("updater-{}", self.as_str())
    }

    pub fn manifest_url(self) -> String {
        format!("{}/{}/latest.json", RELEASES_BASE, self.release_tag())
    }
}

impl fmt::Display for UpdateChannel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

impl FromStr for UpdateChannel {
    type Err = IstoryaError;

    fn from_str(value: &str) -> Result<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "stable" => Ok(Self::Stable),
            "beta" => Ok(Self::Beta),
            "development" => Ok(Self::Development),
            other => Err(IstoryaError::invalid_input(format!(
                "unknown update channel: {other}"
            ))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn channels_have_stable_manifest_urls() {
        assert_eq!(UpdateChannel::Stable.as_str(), "stable");
        assert_eq!(UpdateChannel::Stable.release_tag(), "updater-stable");
        assert_eq!(
            UpdateChannel::Stable.manifest_url(),
            "https://github.com/markusknave/istorya/releases/download/updater-stable/latest.json"
        );
        assert_eq!(UpdateChannel::Beta.release_tag(), "updater-beta");
        assert_eq!(
            UpdateChannel::Development.release_tag(),
            "updater-development"
        );
    }

    #[test]
    fn channels_parse_and_reject_unknown_values() {
        assert_eq!(
            "stable".parse::<UpdateChannel>().unwrap(),
            UpdateChannel::Stable
        );
        assert_eq!(
            " BETA ".parse::<UpdateChannel>().unwrap(),
            UpdateChannel::Beta
        );
        assert_eq!(
            "development".parse::<UpdateChannel>().unwrap(),
            UpdateChannel::Development
        );
        assert!("nightly".parse::<UpdateChannel>().is_err());
    }
}
