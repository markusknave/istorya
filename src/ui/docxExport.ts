import { strToU8, zipSync } from 'fflate';
import type { BookExportOptions } from './bookExport';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function run(text: string, bold = false, italic = false): string {
  if (text === '') {
    return '';
  }
  const properties = `${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}`;
  return `<w:r>${
    properties ? `<w:rPr>${properties}</w:rPr>` : ''
  }<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function inlineRuns(text: string): string {
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]*\]\([^)]*\))/g;
  let output = '';
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) {
      output += run(text.slice(last, start));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      output += run(token.slice(2, -2), true);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      output += run(token.slice(1, -1), false, true);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      output += run(token.slice(1, -1));
    } else {
      const label = /^\[([^\]]*)\]\(([^)]*)\)$/.exec(token)?.[1] ?? token;
      output += run(label);
    }
    last = start + token.length;
  }
  if (last < text.length) {
    output += run(text.slice(last));
  }
  return output;
}

function paragraphs(markdown: string): string {
  return markdown
    .split(/\r?\n/)
    .map((line) => {
      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        const level = heading[1]?.length ?? 1;
        const size = level === 1 ? 32 : level === 2 ? 28 : 24;
        return `<w:p><w:pPr><w:spacing w:after="240"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escapeXml(heading[2] ?? '')}</w:t></w:r></w:p>`;
      }
      const stripped = line.replace(/^>\s?/, '').replace(/^[-*+]\s+/, '');
      return `<w:p>${inlineRuns(stripped)}</w:p>`;
    })
    .join('');
}

function pageBreak(): string {
  return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
}

function titlePage(options: BookExportOptions): string {
  if (!options.titlePage) {
    return '';
  }
  const title = escapeXml(options.title?.trim() || 'Untitled');
  const author = options.author?.trim();
  return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="2800" w:after="240"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="56"/></w:rPr><w:t xml:space="preserve">${title}</w:t></w:r></w:p>${
    author
      ? `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">${escapeXml(author)}</w:t></w:r></w:p>`
      : ''
  }${pageBreak()}`;
}

function tableOfContents(markdown: string, options: BookExportOptions): string {
  if (!options.includeToc) {
    return '';
  }
  const headings = markdown
    .split(/\r?\n/)
    .map((line) => /^##\s+(.+)$/.exec(line)?.[1]?.trim())
    .filter((heading): heading is string => Boolean(heading));
  return `<w:p><w:pPr><w:spacing w:after="240"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t>Contents</w:t></w:r></w:p>${headings
    .map(
      (heading) =>
        `<w:p><w:r><w:t xml:space="preserve">${escapeXml(heading)}</w:t></w:r></w:p>`,
    )
    .join('')}${pageBreak()}`;
}

function headerFooterPart(tag: 'hdr' | 'ftr', text: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:${tag} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>
</w:${tag}>`;
}

export function markdownToDocx(
  markdown: string,
  options: BookExportOptions = {},
): Uint8Array {
  const header = options.header?.trim();
  const footer = options.footer?.trim();
  const references = [
    header ? '<w:headerReference w:type="default" r:id="rId1"/>' : '',
    footer ? '<w:footerReference w:type="default" r:id="rId2"/>' : '',
  ]
    .filter(Boolean)
    .join('');
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:body>${titlePage(options)}${tableOfContents(markdown, options)}${paragraphs(markdown)}<w:sectPr>${references}<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body>
</w:document>`;

  const contentTypes = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    header
      ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>'
      : '',
    footer
      ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  const documentRelationships = [
    header
      ? '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>'
      : '',
    footer
      ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  const entries: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
${contentTypes}
</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`),
    'word/document.xml': strToU8(documentXml),
  };
  if (header || footer) {
    entries['word/_rels/document.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${documentRelationships}
</Relationships>`);
  }
  if (header) {
    entries['word/header1.xml'] = strToU8(headerFooterPart('hdr', header));
  }
  if (footer) {
    entries['word/footer1.xml'] = strToU8(headerFooterPart('ftr', footer));
  }
  return zipSync(entries);
}
