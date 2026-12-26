import { strToU8, zipSync } from 'fflate';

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
        return `<w:p><w:pPr><w:spacing w:after="240"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t xml:space="preserve">${escapeXml(heading[2] ?? '')}</w:t></w:r></w:p>`;
      }
      const stripped = line.replace(/^>\s?/, '').replace(/^[-*+]\s+/, '');
      return `<w:p>${inlineRuns(stripped)}</w:p>`;
    })
    .join('');
}

export function markdownToDocx(markdown: string): Uint8Array {
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>${paragraphs(markdown)}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body>
</w:document>`;

  return zipSync({
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`),
    'word/document.xml': strToU8(documentXml),
  });
}
