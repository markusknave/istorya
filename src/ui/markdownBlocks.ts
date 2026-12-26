export type MarkdownBlockKind =
  | 'heading'
  | 'paragraph'
  | 'list'
  | 'quote'
  | 'code'
  | 'table'
  | 'html'
  | 'blank';

export interface MarkdownBlock {
  kind: MarkdownBlockKind;
  source: string;
  editable: boolean;
  level?: number;
}

const LINE_PATTERN = /[^\n]*\n|[^\n]+$/g;

function linesOf(source: string): string[] {
  return source.match(LINE_PATTERN) ?? [];
}

function isBlank(line: string): boolean {
  return line.trim() === '';
}

function isTable(line: string): boolean {
  return line.trimStart().startsWith('|');
}

function isHtml(line: string): boolean {
  return /^\s*<[A-Za-z!/]/.test(line);
}

export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  const lines = linesOf(source);
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    const trimmed = line.trimStart();
    if (isBlank(line)) {
      blocks.push({ kind: 'blank', source: line, editable: false });
      index += 1;
      continue;
    }
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      const fence = trimmed.slice(0, 3);
      let code = line;
      index += 1;
      while (index < lines.length) {
        const next = lines[index] ?? '';
        code += next;
        index += 1;
        if (next.trimStart().startsWith(fence)) {
          break;
        }
      }
      blocks.push({ kind: 'code', source: code, editable: true });
      continue;
    }
    if (isTable(line) || isHtml(line)) {
      const kind: MarkdownBlockKind = isTable(line) ? 'table' : 'html';
      let raw = line;
      index += 1;
      while (index < lines.length && !isBlank(lines[index] ?? '')) {
        raw += lines[index] ?? '';
        index += 1;
      }
      blocks.push({ kind, source: raw, editable: kind === 'table' });
      continue;
    }
    const heading = /^(#{1,6})\s+/.exec(trimmed);
    if (heading) {
      blocks.push({
        kind: 'heading',
        source: line,
        editable: true,
        level: heading[1]?.length ?? 1,
      });
      index += 1;
      continue;
    }
    if (trimmed.startsWith('>')) {
      let quote = line;
      index += 1;
      while (index < lines.length && (lines[index] ?? '').trimStart().startsWith('>')) {
        quote += lines[index] ?? '';
        index += 1;
      }
      blocks.push({ kind: 'quote', source: quote, editable: true });
      continue;
    }
    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      let list = line;
      index += 1;
      while (index < lines.length) {
        const next = lines[index] ?? '';
        const nextTrimmed = next.trimStart();
        if (
          isBlank(next) ||
          (!/^[-*+]\s+/.test(nextTrimmed) && !/^\d+\.\s+/.test(nextTrimmed))
        ) {
          break;
        }
        list += next;
        index += 1;
      }
      blocks.push({ kind: 'list', source: list, editable: true });
      continue;
    }
    let paragraph = line;
    index += 1;
    while (index < lines.length) {
      const next = lines[index] ?? '';
      const nextTrimmed = next.trimStart();
      if (
        isBlank(next) ||
        nextTrimmed.startsWith('```') ||
        nextTrimmed.startsWith('~~~') ||
        nextTrimmed.startsWith('#') ||
        nextTrimmed.startsWith('>') ||
        isTable(next) ||
        isHtml(next) ||
        /^[-*+]\s+/.test(nextTrimmed) ||
        /^\d+\.\s+/.test(nextTrimmed)
      ) {
        break;
      }
      paragraph += next;
      index += 1;
    }
    blocks.push({ kind: 'paragraph', source: paragraph, editable: true });
  }
  return blocks;
}

export function replaceBlockSource(
  blocks: MarkdownBlock[],
  index: number,
  source: string,
): MarkdownBlock[] {
  const block = blocks[index];
  if (!block) {
    throw new Error(`No Markdown block at index ${index}`);
  }
  if (!block.editable) {
    throw new Error(`Markdown block ${block.kind} is read-only`);
  }
  let nextSource = source;
  if (block.source.endsWith('\r\n')) {
    nextSource = source.replace(/\r?\n/g, '\r\n');
    if (!nextSource.endsWith('\r\n')) {
      nextSource += '\r\n';
    }
  } else if (block.source.endsWith('\n') && !source.endsWith('\n')) {
    nextSource = `${source}\n`;
  }
  return blocks.map((item, itemIndex) =>
    itemIndex === index ? { ...item, source: nextSource } : item,
  );
}

export function serializeMarkdownBlocks(blocks: MarkdownBlock[]): string {
  return blocks.map((block) => block.source).join('');
}

export function blockText(block: MarkdownBlock): string {
  if (block.kind === 'heading') {
    return block.source.replace(/^\s*#{1,6}\s+/, '').trimEnd();
  }
  if (block.kind === 'quote') {
    return block.source.replace(/^\s*>\s?/gm, '').trimEnd();
  }
  return block.source.trimEnd();
}
