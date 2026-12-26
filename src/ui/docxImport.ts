import { strFromU8, unzipSync } from 'fflate';

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function escapeText(value: string): string {
  return value.replace(/([\\*_`[\]])/g, '\\$1');
}

function runsToMarkdown(paragraph: Element): string {
  let output = '';
  for (const run of Array.from(
    paragraph.getElementsByTagNameNS(WORD_NS, 'r'),
  )) {
    const text = Array.from(run.getElementsByTagNameNS(WORD_NS, 't'))
      .map((node) => node.textContent ?? '')
      .join('');
    if (text === '') {
      continue;
    }
    const properties = run.getElementsByTagNameNS(WORD_NS, 'rPr')[0];
    const bold = (properties?.getElementsByTagNameNS(WORD_NS, 'b').length ?? 0) > 0;
    const italic =
      (properties?.getElementsByTagNameNS(WORD_NS, 'i').length ?? 0) > 0;
    const value = escapeText(text);
    if (bold && italic) {
      output += `***${value}***`;
    } else if (bold) {
      output += `**${value}**`;
    } else if (italic) {
      output += `*${value}*`;
    } else {
      output += value;
    }
  }
  return output;
}

export async function docxToMarkdown(data: ArrayBuffer): Promise<string> {
  const entries = unzipSync(new Uint8Array(data));
  const documentFile = entries['word/document.xml'];
  if (!documentFile) {
    throw new Error('DOCX has no word/document.xml.');
  }
  const parsed = new DOMParser().parseFromString(
    strFromU8(documentFile),
    'application/xml',
  );
  if (parsed.getElementsByTagName('parsererror').length > 0) {
    throw new Error('DOCX document XML is invalid.');
  }
  const paragraphs = Array.from(
    parsed.getElementsByTagNameNS(WORD_NS, 'p'),
  ).map((paragraph) => {
    const text = runsToMarkdown(paragraph);
    if (text === '') {
      return '';
    }
    const style =
      paragraph
        .getElementsByTagNameNS(WORD_NS, 'pStyle')[0]
        ?.getAttribute('w:val') ?? '';
    const heading = /^Heading([1-6])$/.exec(style);
    return heading ? `${'#'.repeat(Number(heading[1]))} ${text}` : text;
  });
  return `${paragraphs.join('\n\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
