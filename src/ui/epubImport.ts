import { strFromU8, unzipSync } from 'fflate';
import { htmlToMarkdown } from './htmlImport';

const CONTAINER_NS = 'urn:oasis:names:tc:opendocument:xmlns:container';
const OPF_NS = 'http://www.idpf.org/2007/opf';
const DC_NS = 'http://purl.org/dc/elements/1.1/';
const XHTML_TYPE = 'application/xhtml+xml';

function resolvePath(basePath: string, href: string): string {
  const decoded = decodeURIComponent(href.split('#')[0] ?? '');
  if (decoded.startsWith('/')) {
    return decoded.slice(1);
  }
  const base = basePath.split('/').slice(0, -1);
  const stack = [...base];
  for (const part of decoded.split('/')) {
    if (part === '' || part === '.') {
      continue;
    }
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

export function epubToMarkdown(data: ArrayBuffer): {
  title: string;
  markdown: string;
} {
  const entries = unzipSync(new Uint8Array(data));
  const containerFile = entries['META-INF/container.xml'];
  if (!containerFile) {
    throw new Error('EPUB has no container.xml.');
  }
  const container = new DOMParser().parseFromString(
    strFromU8(containerFile),
    'application/xml',
  );
  const opfPath = container
    .getElementsByTagNameNS(CONTAINER_NS, 'rootfile')[0]
    ?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('EPUB container has no package path.');
  }
  const opfFile = entries[opfPath];
  if (!opfFile) {
    throw new Error('EPUB package document is missing.');
  }
  const opf = new DOMParser().parseFromString(
    strFromU8(opfFile),
    'application/xml',
  );
  if (opf.getElementsByTagName('parsererror').length > 0) {
    throw new Error('EPUB package document is invalid.');
  }
  const title =
    opf.getElementsByTagNameNS(DC_NS, 'title')[0]?.textContent?.trim() ?? '';
  const manifest = new Map<string, { href: string; type: string }>();
  for (const item of Array.from(
    opf.getElementsByTagNameNS(OPF_NS, 'item'),
  )) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    const type = item.getAttribute('media-type') ?? '';
    if (id && href) {
      manifest.set(id, { href, type });
    }
  }
  const spine = Array.from(opf.getElementsByTagNameNS(OPF_NS, 'itemref'))
    .map((item) => item.getAttribute('idref') ?? '')
    .map((id) => manifest.get(id))
    .filter(
      (item): item is { href: string; type: string } =>
        item !== undefined && item.type === XHTML_TYPE,
    );
  const documents = spine.length > 0 ? spine : Array.from(manifest.values());
  const markdown = documents
    .map((item) => {
      const path = resolvePath(opfPath, item.href);
      const file = entries[path];
      return file ? htmlToMarkdown(strFromU8(file)) : '';
    })
    .filter((value) => value.trim() !== '')
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (markdown === '') {
    throw new Error('EPUB has no readable chapters.');
  }
  return { title, markdown: `${markdown}\n` };
}
