import { strToU8, zipSync } from 'fflate';
import type { BookExportOptions } from './bookExport';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function xhtmlBody(html: string): string {
  return html
    .replace(/<br>/g, '<br/>')
    .replace(/<hr>/g, '<hr/>')
    .replace(/<img([^>]*)>/g, '<img$1/>');
}

export function buildEpub(
  title: string,
  html: string,
  options: BookExportOptions = {},
): Uint8Array {
  const safeTitle = escapeXml(title);
  const author = options.author?.trim();
  const header = options.header?.trim();
  const footer = options.footer?.trim();
  const identifier = `istorya-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const titlePage = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">
<head><title>${safeTitle}</title><style>body{font-family:serif;text-align:center;margin:24% 8%;}h1{font-size:2.2em;}</style></head>
<body><h1>${safeTitle}</h1>${author ? `<p>${escapeXml(author)}</p>` : ''}</body>
</html>`;
  const chapterHeader = header ? `<header>${escapeXml(header)}</header>` : '';
  const chapterFooter = footer ? `<footer>${escapeXml(footer)}</footer>` : '';
  const chapterWithFrame = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">
<head><title>${safeTitle}</title><style>header,footer{font-family:sans-serif;font-size:0.85em;color:#555;text-align:center;margin:0.75em 0;}</style></head>
<body>${chapterHeader}${xhtmlBody(html)}${chapterFooter}</body>
</html>`;
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    options.titlePage
      ? '<item id="titlepage" href="title.xhtml" media-type="application/xhtml+xml"/>'
      : '',
    '<item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/>',
  ]
    .filter(Boolean)
    .join('\n');
  const spine = [
    options.titlePage ? '<itemref idref="titlepage"/>' : '',
    '<itemref idref="chapter"/>',
  ]
    .filter(Boolean)
    .join('');
  const entries: Record<string, Uint8Array> = {
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`),
    'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${escapeXml(identifier)}</dc:identifier>
<dc:title>${safeTitle}</dc:title>
<dc:language>en</dc:language>
${author ? `<dc:creator>${escapeXml(author)}</dc:creator>` : ''}
</metadata>
<manifest>
${manifest}
</manifest>
<spine>${spine}</spine>
</package>`),
    'OEBPS/nav.xhtml': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head><title>Contents</title></head>
<body><nav epub:type="toc"><h1>Contents</h1><ol>${options.titlePage ? `<li><a href="title.xhtml">${safeTitle}</a></li>` : ''}<li><a href="chapter.xhtml">${safeTitle}</a></li></ol></nav></body>
</html>`),
    'OEBPS/chapter.xhtml': strToU8(chapterWithFrame),
  };
  if (options.titlePage) {
    entries['OEBPS/title.xhtml'] = strToU8(titlePage);
  }
  return zipSync(entries, { level: 0 });
}
