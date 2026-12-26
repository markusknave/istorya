use crate::error::Result;
use crate::manuscript::Manuscript;
use serde::Serialize;

const MAX_ISSUES: usize = 100;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanguageIssueView {
    pub id: String,
    pub document_id: String,
    pub document_title: String,
    pub kind: String,
    pub severity: String,
    pub message: String,
    pub excerpt: String,
}

fn excerpt(line: &str) -> String {
    let trimmed = line.trim();
    let mut output: String = trimmed.chars().take(120).collect();
    if trimmed.chars().count() > 120 {
        output.push('…');
    }
    output
}

fn normalize_word(word: &str) -> String {
    word.trim_matches(|character: char| {
        !character.is_alphanumeric() && character != '\'' && character != '’'
    })
    .to_lowercase()
}

fn repeated_word(line: &str) -> Option<(usize, String)> {
    let words: Vec<&str> = line.split_whitespace().collect();
    for index in 1..words.len() {
        let previous = normalize_word(words[index - 1]);
        let current = normalize_word(words[index]);
        if previous.chars().count() > 1
            && previous == current
            && previous
                .chars()
                .all(|character| character.is_alphabetic() || character == '\'' || character == '’')
        {
            let column = line
                .find(words[index])
                .map(|offset| line[..offset].chars().count() + 1)
                .unwrap_or(1);
            return Some((column, format!("Repeated word: \"{previous}\"")));
        }
    }
    None
}

fn space_before_punctuation(line: &str) -> Option<(usize, String)> {
    let characters: Vec<char> = line.chars().collect();
    for (index, character) in characters.iter().enumerate() {
        if !character.is_whitespace() {
            continue;
        }
        let Some(next) = characters.get(index + 1) else {
            continue;
        };
        let is_terminal_period = *next == '.'
            && !matches!(characters.get(index + 2), Some('.'))
            && !matches!(characters.get(index + 2), Some(')'));
        if matches!(next, ',' | ';' | ':' | '!' | '?') || is_terminal_period {
            return Some((index + 1, format!("Remove the space before \"{next}\".")));
        }
    }
    None
}

fn missing_space_after_punctuation(line: &str) -> Option<(usize, String)> {
    let characters: Vec<char> = line.chars().collect();
    for (index, character) in characters.iter().enumerate() {
        let Some(next) = characters.get(index + 1) else {
            continue;
        };
        if matches!(character, ',' | ';' | ':' | '!' | '?') && next.is_alphabetic() {
            return Some((index + 1, format!("Add a space after \"{character}\".")));
        }
        if *character == '.'
            && next.is_uppercase()
            && !index
                .checked_sub(1)
                .and_then(|previous| characters.get(previous))
                .is_some_and(char::is_ascii_digit)
            && characters.get(index + 2) != Some(&'.')
        {
            return Some((index + 1, "Add a space after the period.".into()));
        }
    }
    None
}

fn repeated_spaces(line: &str) -> Option<(usize, String)> {
    let trimmed = line.trim_start();
    let characters: Vec<char> = trimmed.chars().collect();
    for index in 0..characters.len().saturating_sub(1) {
        if characters[index] == ' '
            && characters[index + 1] == ' '
            && characters[index + 2..]
                .iter()
                .any(|character| !character.is_whitespace())
        {
            return Some((index + 1, "Repeated spaces.".into()));
        }
    }
    None
}

fn opening_bracket_spacing(line: &str) -> Option<(usize, String)> {
    let characters: Vec<char> = line.chars().collect();
    for (index, character) in characters.iter().enumerate() {
        if matches!(character, '(' | '[')
            && characters
                .get(index + 1)
                .is_some_and(|next| next.is_whitespace())
        {
            return Some((
                index + 1,
                format!("Remove the space after \"{character}\"."),
            ));
        }
    }
    None
}

fn closing_bracket_spacing(line: &str) -> Option<(usize, String)> {
    let characters: Vec<char> = line.chars().collect();
    for (index, character) in characters.iter().enumerate() {
        if character.is_whitespace()
            && characters
                .get(index + 1)
                .is_some_and(|next| matches!(next, ')' | ']'))
        {
            let next = characters[index + 1];
            return Some((index + 1, format!("Remove the space before \"{next}\".")));
        }
    }
    None
}

fn repeated_punctuation(line: &str) -> Option<(usize, String)> {
    let characters: Vec<char> = line.chars().collect();
    for index in 1..characters.len() {
        let current = characters[index];
        if current == characters[index - 1] && matches!(current, '!' | '?' | ',' | ';' | ':') {
            return Some((
                index + 1,
                format!("Repeated punctuation: \"{current}{current}\""),
            ));
        }
    }
    None
}

struct RuleFinding {
    rule: &'static str,
    kind: &'static str,
    severity: &'static str,
    column: usize,
    message: String,
}

struct IssueContext<'a> {
    issues: &'a mut Vec<LanguageIssueView>,
    document_id: &'a str,
    document_title: &'a str,
    line_number: usize,
    line: &'a str,
}

impl IssueContext<'_> {
    fn push(&mut self, finding: RuleFinding) -> bool {
        if self.issues.len() >= MAX_ISSUES {
            return false;
        }
        self.issues.push(LanguageIssueView {
            id: format!(
                "{}:{}:{}:{}",
                self.document_id, self.line_number, finding.column, finding.rule
            ),
            document_id: self.document_id.to_string(),
            document_title: self.document_title.to_string(),
            kind: finding.kind.to_string(),
            severity: finding.severity.to_string(),
            message: finding.message,
            excerpt: excerpt(self.line),
        });
        self.issues.len() < MAX_ISSUES
    }
}

pub fn scan_content(
    document_id: &str,
    document_title: &str,
    content: &str,
    issues: &mut Vec<LanguageIssueView>,
) -> bool {
    let mut in_code = false;
    for (line_index, line) in content.lines().enumerate() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_code = !in_code;
            continue;
        }
        if in_code || trimmed.is_empty() {
            continue;
        }
        if trimmed.contains("http://") || trimmed.contains("https://") {
            continue;
        }
        let mut context = IssueContext {
            issues,
            document_id,
            document_title,
            line_number: line_index + 1,
            line,
        };
        let mut findings = Vec::new();
        let mut collect = |rule, kind, severity, result: Option<(usize, String)>| {
            if let Some((column, message)) = result {
                findings.push(RuleFinding {
                    rule,
                    kind,
                    severity,
                    column,
                    message,
                });
            }
        };
        collect("repeated_word", "grammar", "warning", repeated_word(line));
        collect(
            "space_before_punctuation",
            "punctuation",
            "warning",
            space_before_punctuation(line),
        );
        collect(
            "missing_space_after_punctuation",
            "punctuation",
            "warning",
            missing_space_after_punctuation(line),
        );
        collect(
            "repeated_punctuation",
            "punctuation",
            "info",
            repeated_punctuation(line),
        );
        collect(
            "repeated_spaces",
            "punctuation",
            "info",
            repeated_spaces(line),
        );
        collect(
            "bracket_spacing",
            "punctuation",
            "warning",
            opening_bracket_spacing(line),
        );
        collect(
            "closing_bracket_spacing",
            "punctuation",
            "warning",
            closing_bracket_spacing(line),
        );
        drop(collect);
        for finding in findings {
            if !context.push(finding) {
                return false;
            }
        }
    }
    true
}

pub fn check_manuscript(manuscript: &Manuscript) -> Result<Vec<LanguageIssueView>> {
    let scan = manuscript.scan();
    let mut issues = Vec::new();
    for book in scan.books {
        let mut documents = vec![(book.id.clone(), book.title.clone())];
        for chapter in &book.chapters {
            documents.push((chapter.id.clone(), chapter.title.clone()));
            for scene in &chapter.scenes {
                documents.push((scene.id.clone(), scene.title.clone()));
            }
        }
        for (document_id, title) in documents {
            if issues.len() >= MAX_ISSUES {
                return Ok(issues);
            }
            let document = manuscript.read(&document_id)?;
            if !scan_content(&document.id, &title, &document.content, &mut issues) {
                return Ok(issues);
            }
        }
    }
    Ok(issues)
}
