import type { BookExportOptions } from './bookExport';

interface TextBlock {
  heading?: string;
  text?: string;
  level?: number;
}

interface Line {
  text: string;
  size: number;
  bold: boolean;
  advance: number;
  center?: boolean;
  pageBreak?: boolean;
}

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 54;
const BOTTOM = 58;

function ascii(value: string): string {
  return [...value]
    .map((character) => {
      const code = character.codePointAt(0) ?? 63;
      if (code === 10 || code === 13 || code === 9) {
        return ' ';
      }
      return code >= 32 && code <= 255 ? character : '?';
    })
    .join('');
}

function wrap(value: string, limit: number): string[] {
  const words = value.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > limit && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

function escapePdf(value: string): string {
  return ascii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function makeLines(
  title: string,
  blocks: TextBlock[],
  options: BookExportOptions,
): Line[] {
  const lines: Line[] = [];
  if (options.titlePage) {
    lines.push({ text: '', size: 28, bold: true, advance: 180 });
    for (const text of wrap(title, 26)) {
      lines.push({ text, size: 28, bold: true, advance: 36, center: true });
    }
    const author = options.author?.trim();
    if (author) {
      lines.push({ text: '', size: 14, bold: false, advance: 24 });
      for (const text of wrap(author, 50)) {
        lines.push({ text, size: 14, bold: false, advance: 20, center: true });
      }
    }
    lines.push({ text: '', size: 11, bold: false, advance: 0, pageBreak: true });
  }
  for (const text of wrap(title, 62)) {
    lines.push({ text, size: 16, bold: true, advance: 20 });
  }
  lines.push({ text: '', size: 11, bold: false, advance: 8 });
  if (options.includeToc) {
    lines.push({ text: 'Contents', size: 16, bold: true, advance: 24 });
    const headings = blocks
      .map((block) => block.heading?.trim())
      .filter((heading): heading is string => Boolean(heading));
    for (const heading of headings) {
      for (const text of wrap(heading, 80)) {
        lines.push({ text, size: 11, bold: false, advance: 17 });
      }
    }
    lines.push({ text: '', size: 11, bold: false, advance: 0, pageBreak: true });
  }
  for (const block of blocks) {
    if (block.heading) {
      for (const text of wrap(block.heading, 62)) {
        lines.push({ text, size: 16, bold: true, advance: 20 });
      }
      lines.push({ text: '', size: 11, bold: false, advance: 8 });
    }
    if (block.text) {
      for (const paragraph of block.text.split(/\n{2,}/)) {
        for (const text of wrap(paragraph.replace(/\n/g, ' '), 92)) {
          lines.push({ text, size: 11, bold: false, advance: 15 });
        }
        lines.push({ text: '', size: 11, bold: false, advance: 8 });
      }
    }
  }
  return lines;
}

export function buildTextPdf(
  title: string,
  blocks: TextBlock[],
  options: BookExportOptions = {},
): Uint8Array {
  const pages: string[][] = [];
  let page: string[] = [];
  let y = PAGE_HEIGHT - MARGIN;
  const lines = makeLines(title, blocks, options);
  for (const line of lines) {
    if (line.pageBreak) {
      if (page.length > 0) {
        pages.push(page);
      }
      page = [];
      y = PAGE_HEIGHT - MARGIN;
      continue;
    }
    if (y - line.advance < BOTTOM) {
      pages.push(page);
      page = [];
      y = PAGE_HEIGHT - MARGIN;
    }
    const font = line.bold ? '/F2' : '/F1';
    const x = line.center
      ? Math.max(MARGIN, (PAGE_WIDTH - line.text.length * line.size * 0.5) / 2)
      : MARGIN;
    page.push(
      `BT ${font} ${line.size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${escapePdf(line.text)}) Tj ET`,
    );
    y -= line.advance;
  }
  if (page.length > 0) {
    pages.push(page);
  }
  if (pages.length === 0) {
    pages.push([]);
  }
  const header = options.header?.trim();
  const footer = options.footer?.trim();
  pages.forEach((linesOnPage, index) => {
    if (options.titlePage && index === 0) {
      return;
    }
    if (header) {
      const text = header
        .replaceAll('{page}', String(index + 1))
        .replaceAll('{pages}', String(pages.length));
      linesOnPage.push(
        `BT /F1 9 Tf ${MARGIN} ${(PAGE_HEIGHT - 28).toFixed(2)} Td (${escapePdf(text)}) Tj ET`,
      );
    }
    if (footer) {
      const text = footer
        .replaceAll('{page}', String(index + 1))
        .replaceAll('{pages}', String(pages.length));
      linesOnPage.push(`BT /F1 9 Tf ${MARGIN} 26 Td (${escapePdf(text)}) Tj ET`);
    }
  });

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (value: string | Uint8Array): void => {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string): void => {
    offsets[id] = length;
    push(`${id} 0 obj\n${body}\nendobj\n`);
  };
  push('%PDF-1.4\n');
  const pageIds = pages.map((_, index) => 5 + index * 2);
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(
    2,
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  );
  object(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  object(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  pages.forEach((linesOnPage, index) => {
    const pageId = pageIds[index]!;
    const contentId = pageId + 1;
    object(
      pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    const content = linesOnPage.join('\n');
    const bytes = encoder.encode(content);
    offsets[contentId] = length;
    push(`${contentId} 0 obj\n<< /Length ${bytes.length} >>\nstream\n`);
    push(bytes);
    push('\nendstream\nendobj\n');
  });
  const xref = length;
  const maxId = 4 + pages.length * 2;
  push(`xref\n0 ${maxId + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= maxId; id += 1) {
    push(`${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}
