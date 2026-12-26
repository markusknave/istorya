import type { LanguageIssueView } from './types';

const MAX_ISSUES = 100;

interface RuleMatch {
  rule: string;
  kind: 'grammar' | 'punctuation';
  severity: 'warning' | 'info';
  column: number;
  message: string;
}

function excerpt(line: string): string {
  const trimmed = line.trim();
  return trimmed.length > 120 ? `${trimmed.slice(0, 120)}…` : trimmed;
}

function normalizeWord(word: string): string {
  return word
    .replace(/^[^0-9A-Za-zÀ-ÿ]+|[^0-9A-Za-zÀ-ÿ]+$/g, '')
    .replace(/^'+|'+$/g, '')
    .toLowerCase();
}

function repeatedWord(line: string): RuleMatch | null {
  const words = line.split(/\s+/).filter(Boolean);
  for (let index = 1; index < words.length; index += 1) {
    const previous = normalizeWord(words[index - 1]!);
    const current = normalizeWord(words[index]!);
    if (
      previous.length > 1 &&
      previous === current &&
      /^[a-zà-ÿ'’]+$/i.test(previous)
    ) {
      return {
        rule: 'repeated_word',
        kind: 'grammar',
        severity: 'warning',
        column: Math.max(1, line.indexOf(words[index]!) + 1),
        message: `Repeated word: "${previous}"`,
      };
    }
  }
  return null;
}

function spaceBeforePunctuation(line: string): RuleMatch | null {
  for (let index = 0; index < line.length; index += 1) {
    if (!/\s/.test(line[index]!)) {
      continue;
    }
    const next = line[index + 1];
    if (!next) {
      continue;
    }
    const terminalPeriod =
      next === '.' && line[index + 2] !== '.' && line[index + 2] !== ')';
    if (/[',;:!?]/.test(next) || terminalPeriod) {
      return {
        rule: 'space_before_punctuation',
        kind: 'punctuation',
        severity: 'warning',
        column: index + 1,
        message: `Remove the space before "${next}".`,
      };
    }
  }
  return null;
}

function missingSpaceAfterPunctuation(line: string): RuleMatch | null {
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]!;
    const next = line[index + 1];
    if (!next) {
      continue;
    }
    if (/[',;:!?]/.test(character) && /[A-Za-zÀ-ÿ]/.test(next)) {
      return {
        rule: 'missing_space_after_punctuation',
        kind: 'punctuation',
        severity: 'warning',
        column: index + 1,
        message: `Add a space after "${character}".`,
      };
    }
    if (
      character === '.' &&
      /[A-Z]/.test(next) &&
      !/[0-9]/.test(line[index - 1] ?? '') &&
      line[index + 2] !== '.'
    ) {
      return {
        rule: 'missing_space_after_punctuation',
        kind: 'punctuation',
        severity: 'warning',
        column: index + 1,
        message: 'Add a space after the period.',
      };
    }
  }
  return null;
}

function repeatedSpaces(line: string): RuleMatch | null {
  const trimmed = line.trimStart();
  for (let index = 0; index < trimmed.length - 1; index += 1) {
    if (
      trimmed[index] === ' ' &&
      trimmed[index + 1] === ' ' &&
      /[^ \t]/.test(trimmed.slice(index + 2))
    ) {
      return {
        rule: 'repeated_spaces',
        kind: 'punctuation',
        severity: 'info',
        column: index + 1,
        message: 'Repeated spaces.',
      };
    }
  }
  return null;
}

function openingBracketSpacing(line: string): RuleMatch | null {
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]!;
    const next = line[index + 1];
    if (next && /[(\[]/.test(character) && /\s/.test(next)) {
      return {
        rule: 'bracket_spacing',
        kind: 'punctuation',
        severity: 'warning',
        column: index + 1,
        message: `Remove the space after "${character}".`,
      };
    }
  }
  return null;
}

function closingBracketSpacing(line: string): RuleMatch | null {
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]!;
    const next = line[index + 1];
    if (next && /\s/.test(character) && /[)\]]/.test(next)) {
      return {
        rule: 'closing_bracket_spacing',
        kind: 'punctuation',
        severity: 'warning',
        column: index + 1,
        message: `Remove the space before "${next}".`,
      };
    }
  }
  return null;
}

function repeatedPunctuation(line: string): RuleMatch | null {
  for (let index = 1; index < line.length; index += 1) {
    const current = line[index]!;
    if (current === line[index - 1] && /[!?,;:]/.test(current)) {
      return {
        rule: 'repeated_punctuation',
        kind: 'punctuation',
        severity: 'info',
        column: index + 1,
        message: `Repeated punctuation: "${current}${current}"`,
      };
    }
  }
  return null;
}

export function scanLanguageDocument(
  documentId: string,
  documentTitle: string,
  content: string,
): LanguageIssueView[] {
  const issues: LanguageIssueView[] = [];
  let inCode = false;
  for (const [lineIndex, line] of content.split(/\r?\n/).entries()) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCode = !inCode;
      continue;
    }
    if (inCode || trimmed === '' || trimmed.includes('http://') || trimmed.includes('https://')) {
      continue;
    }
    const matches = [
      repeatedWord(line),
      spaceBeforePunctuation(line),
      missingSpaceAfterPunctuation(line),
      repeatedPunctuation(line),
      repeatedSpaces(line),
      openingBracketSpacing(line),
      closingBracketSpacing(line),
    ].filter((match): match is RuleMatch => match !== null);
    for (const match of matches) {
      const lineNumber = lineIndex + 1;
      issues.push({
        id: `${documentId}:${lineNumber}:${match.column}:${match.rule}`,
        documentId,
        documentTitle,
        kind: match.kind,
        severity: match.severity,
        message: match.message,
        excerpt: excerpt(line),
      });
      if (issues.length >= MAX_ISSUES) {
        return issues;
      }
    }
  }
  return issues;
}
