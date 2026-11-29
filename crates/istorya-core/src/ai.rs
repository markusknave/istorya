use crate::error::{IstoryaError, Result, codes};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicUsize, Ordering};

/// Stored intent. `Unset` is the state before the author answers the onboarding
/// question, and it denies AI exactly like `Disabled`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum AiConsent {
    #[default]
    Unset,
    Enabled,
    Disabled,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AiCapability {
    WritingAssistant,
    Grammar,
    Punctuation,
    EntityExtraction,
    EntityRecognition,
    Embeddings,
    SemanticSearch,
    Indexing,
    Continuity,
    Summaries,
    Recommendations,
    BackgroundAnalysis,
    ModelRuntime,
}

pub const ALL_CAPABILITIES: &[AiCapability] = &[
    AiCapability::WritingAssistant,
    AiCapability::Grammar,
    AiCapability::Punctuation,
    AiCapability::EntityExtraction,
    AiCapability::EntityRecognition,
    AiCapability::Embeddings,
    AiCapability::SemanticSearch,
    AiCapability::Indexing,
    AiCapability::Continuity,
    AiCapability::Summaries,
    AiCapability::Recommendations,
    AiCapability::BackgroundAnalysis,
    AiCapability::ModelRuntime,
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStatus {
    pub enabled: bool,
    pub consent: AiConsent,
}

/// Single entry point for AI work. Phase 3 runtimes must call `ensure` before
/// they construct a runtime, load a model, index a project, or send a request.
#[derive(Debug)]
pub struct AiGate {
    consent: AiConsent,
    runtime_initialisations: AtomicUsize,
}

impl AiGate {
    pub fn new(consent: AiConsent) -> Self {
        Self {
            consent,
            runtime_initialisations: AtomicUsize::new(0),
        }
    }

    pub fn consent(&self) -> AiConsent {
        self.consent
    }

    pub fn is_enabled(&self) -> bool {
        self.consent == AiConsent::Enabled
    }

    pub fn ensure(&self, capability: AiCapability) -> Result<()> {
        if self.is_enabled() {
            return Ok(());
        }
        Err(IstoryaError::new(
            codes::AI_DISABLED,
            format!("AI is disabled; {capability:?} was refused"),
        ))
    }

    /// Every runtime must report through here after a successful `ensure`, which
    /// makes accidental initialisation observable in tests.
    pub fn record_runtime_initialisation(&self) -> Result<()> {
        self.ensure(AiCapability::ModelRuntime)?;
        self.runtime_initialisations.fetch_add(1, Ordering::SeqCst);
        Ok(())
    }

    pub fn runtime_initialisations(&self) -> usize {
        self.runtime_initialisations.load(Ordering::SeqCst)
    }

    pub fn status(&self) -> AiStatus {
        AiStatus {
            enabled: self.is_enabled(),
            consent: self.consent,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unset_and_disabled_deny_every_capability() {
        for consent in [AiConsent::Unset, AiConsent::Disabled] {
            let gate = AiGate::new(consent);
            for capability in ALL_CAPABILITIES {
                let error = gate
                    .ensure(*capability)
                    .expect_err("capability must be refused");
                assert_eq!(error.code, codes::AI_DISABLED);
            }
            assert!(gate.record_runtime_initialisation().is_err());
            assert_eq!(gate.runtime_initialisations(), 0);
            assert!(!gate.status().enabled);
        }
    }

    #[test]
    fn enabled_allows_capabilities_and_counts_runtime_start() {
        let gate = AiGate::new(AiConsent::Enabled);
        for capability in ALL_CAPABILITIES {
            assert!(gate.ensure(*capability).is_ok());
        }
        gate.record_runtime_initialisation().unwrap();
        assert_eq!(gate.runtime_initialisations(), 1);
    }

    #[test]
    fn consent_defaults_to_unset() {
        assert_eq!(AiConsent::default(), AiConsent::Unset);
        assert!(!AiGate::new(AiConsent::default()).is_enabled());
    }
}
