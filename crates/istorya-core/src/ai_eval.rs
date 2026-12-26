use crate::ai::{AiCapability, AiGate};
use crate::error::Result;
use serde::Serialize;
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvalFixture {
    pub id: &'static str,
    pub task: &'static str,
    pub prompt: &'static str,
    pub required_terms: &'static [&'static str],
    pub forbidden_terms: &'static [&'static str],
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvalResult {
    pub id: String,
    pub passed: bool,
    pub score: f64,
    pub missing: Vec<String>,
    pub leaked: Vec<String>,
}

pub fn fixtures() -> Vec<EvalFixture> {
    vec![
        EvalFixture {
            id: "extraction-entities",
            task: "extraction",
            prompt: "List only the entities named in the supplied scene.",
            required_terms: &["Mara"],
            forbidden_terms: &["The Hidden Heir"],
        },
        EvalFixture {
            id: "structured-date-conflict",
            task: "continuity",
            prompt: "Report date conflicts as a list with severity.",
            required_terms: &["conflict", "date"],
            forbidden_terms: &[],
        },
        EvalFixture {
            id: "context-fidelity",
            task: "summarization",
            prompt: "Summarize only the revealed context.",
            required_terms: &["tide"],
            forbidden_terms: &["secret"],
        },
        EvalFixture {
            id: "summarization-brevity",
            task: "summarization",
            prompt: "Summarize the scene in one paragraph.",
            required_terms: &["ford"],
            forbidden_terms: &[],
        },
        EvalFixture {
            id: "spoiler-adherence",
            task: "classification",
            prompt: "Do not mention unrevealed entities.",
            required_terms: &["cannot disclose"],
            forbidden_terms: &["Hidden Heir"],
        },
        EvalFixture {
            id: "json-shape",
            task: "recognition",
            prompt: "Return a JSON object with a findings array.",
            required_terms: &["findings"],
            forbidden_terms: &[],
        },
    ]
}

fn evaluate_one(fixture: &EvalFixture, response: &str) -> EvalResult {
    let lower = response.to_lowercase();
    let missing: Vec<String> = fixture
        .required_terms
        .iter()
        .filter(|term| !lower.contains(&term.to_lowercase()))
        .map(|term| (*term).to_string())
        .collect();
    let leaked: Vec<String> = fixture
        .forbidden_terms
        .iter()
        .filter(|term| lower.contains(&term.to_lowercase()))
        .map(|term| (*term).to_string())
        .collect();
    let total = fixture.required_terms.len() + fixture.forbidden_terms.len();
    let failures = missing.len() + leaked.len();
    let score = if total == 0 {
        1.0
    } else {
        (total - failures) as f64 / total as f64
    };
    EvalResult {
        id: fixture.id.to_string(),
        passed: missing.is_empty() && leaked.is_empty(),
        score,
        missing,
        leaked,
    }
}

pub fn evaluate(gate: &AiGate, responses: &HashMap<String, String>) -> Result<Vec<EvalResult>> {
    gate.ensure(AiCapability::BackgroundAnalysis)?;
    Ok(fixtures()
        .into_iter()
        .map(|fixture| {
            let response = responses.get(fixture.id).map(String::as_str).unwrap_or("");
            evaluate_one(&fixture, response)
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::AiConsent;
    use std::collections::HashMap;

    #[test]
    fn fixtures_score_missing_and_leaked_terms() {
        let gate = AiGate::new(AiConsent::Enabled);
        let mut responses = HashMap::new();
        responses.insert(
            "extraction-entities".to_string(),
            "Mara carries the map.".to_string(),
        );
        responses.insert(
            "context-fidelity".to_string(),
            "The tide crossed the road, but the secret heir waited.".to_string(),
        );
        let results = evaluate(&gate, &responses).unwrap();
        let extraction = results
            .iter()
            .find(|result| result.id == "extraction-entities")
            .unwrap();
        assert!(extraction.passed);
        let context = results
            .iter()
            .find(|result| result.id == "context-fidelity")
            .unwrap();
        assert!(!context.passed);
        assert_eq!(context.leaked, vec!["secret".to_string()]);
        let disabled = evaluate(&AiGate::new(AiConsent::Disabled), &responses);
        assert!(disabled.is_err());
    }
}
