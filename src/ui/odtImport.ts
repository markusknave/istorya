import { strFromU8, unzipSync } from 'fflate';

function blockText(node: Element): string {
  return (node.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function walk(node: Element, blocks: string[]): void {
  for (const child of Array.from(node.children)) {
    const name = child.localName;
    if (name === 'h') {
      const level = Number(child.getAttribute('text:outline-level') ?? '1');
      const prefix = '#'.repeat(Math.min(Math.max(level, 1), 6));
      const text = blockText(child);
      if (text) {
        blocks.push(`${prefix} ${text}`);
      }
    } else if (name === 'p') {
      const text = blockText(child);
      if (text) {
        blocks.push(text);
      }
    } else if (name === 'list') {
      for (const item of Array.from(child.children)) {
        if (item.localName === 'list-item') {
          const text = blockText(item);
          if (text) {
            blocks.push(`- ${text}`);
          }
        }
      }
    } else if (name === 'table') {
      for (const row of Array.from(child.children)) {
        if (row.localName !== 'table-row') {
          continue;
        }
        const cells = Array.from(row.children)
          .filter((cell) => cell.localName === 'table-cell')
          .map(blockText);
        if (cells.length > 0) {
          blocks.push(`| ${cells.join(' | ')} |`);
        }
      }
    } else {
      walk(child, blocks);
    }
  }
}

export function odtToMarkdown(bytes: ArrayBuffer): string {
  const archive = unzipSync(new Uint8Array(bytes));
  const content = archive['content.xml'];
  if (!content) {
    throw new Error('ODT archive has no content.xml');
  }
  const document = new DOMParser().parseFromString(
    strFromU8(content),
    'application/xml',
  );
  if (document.querySelector('parsererror')) {
    throw new Error('ODT content is not valid XML');
  }
  const body =
    document.getElementsByTagName('office:text')[0] ??
    document.documentElement;
  const blocks: string[] = [];
  walk(body, blocks);
  return blocks.join('\n\n').trim();
}
