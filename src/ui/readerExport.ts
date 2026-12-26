import type { ReaderView } from '../platform/types';
import { buildTextPdf } from './textPdf';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inline(value: string): string {
  let text = escapeHtml(value);
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
  return text;
}

function markdownHtml(source: string): string {
  return source
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      if (block.startsWith('### ')) {
        return `<h3>${inline(block.slice(4))}</h3>`;
      }
      if (block.startsWith('## ')) {
        return `<h2>${inline(block.slice(3))}</h2>`;
      }
      if (block.startsWith('# ')) {
        return `<h2>${inline(block.slice(2))}</h2>`;
      }
      if (block.startsWith('> ')) {
        return `<blockquote><p>${inline(block.slice(2))}</p></blockquote>`;
      }
      if (/^[-*] /m.test(block)) {
        const items = block
          .split('\n')
          .filter((line) => line.trim())
          .map((line) => `<li>${inline(line.replace(/^[-*]\s+/, ''))}</li>`)
          .join('');
        return `<ul>${items}</ul>`;
      }
      return `<p>${inline(block).replace(/\n/g, '<br/>')}</p>`;
    })
    .join('\n');
}

export function buildReaderHtml(view: ReaderView): string {
  const books = view.books
    .map(
      (book) => `<section>
<h1>${escapeHtml(book.title)}</h1>
${book.chapters
  .map(
    (chapter) => `<article>
<h2>${escapeHtml(chapter.title)}</h2>
${markdownHtml(chapter.content)}
${chapter.scenes
  .map(
    (scene) => `<section>
<h3>${escapeHtml(scene.title)}</h3>
${markdownHtml(scene.content)}
</section>`,
  )
  .join('\n')}
</article>`,
  )
  .join('\n')}
</section>`,
    )
    .join('\n');
  const entities = view.entities
    .map(
      (entity) => `<article>
<h3>${escapeHtml(entity.name)}</h3>
<p class="type">${escapeHtml(entity.typeName)}</p>
${entity.summary ? `<p>${inline(entity.summary)}</p>` : ''}
${entity.fields
  .filter((field) => field.value !== null && field.value !== undefined)
  .map(
    (field) =>
      `<p><strong>${escapeHtml(field.label)}:</strong> ${escapeHtml(
        typeof field.value === 'string' ? field.value : JSON.stringify(field.value),
      )}</p>`,
  )
  .join('\n')}
${entity.references
  .map(
    (reference) =>
      `<p class="reference">${escapeHtml(reference.label || reference.target)}</p>`,
  )
  .join('\n')}
</article>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(view.profile.name)} reader view</title>
<style>
:root { color-scheme: light dark; }
body { margin: 0 auto; max-width: 46rem; padding: 3rem 1.5rem; font: 17px/1.7 Georgia, serif; }
h1, h2, h3 { font-family: ui-sans-serif, system-ui, sans-serif; line-height: 1.25; }
h1 { margin-top: 3rem; border-bottom: 1px solid currentColor; padding-bottom: .4rem; }
h2 { margin-top: 2.2rem; }
article { margin-bottom: 2.5rem; }
blockquote { border-left: 3px solid currentColor; margin-left: 0; padding-left: 1rem; opacity: .8; }
code { font-family: ui-monospace, monospace; font-size: .9em; }
.type { font-family: ui-sans-serif, system-ui, sans-serif; font-size: .85rem; opacity: .7; text-transform: uppercase; }
.reference { font-size: .9rem; opacity: .75; }
.appendix { margin-top: 4rem; }
</style>
</head>
<body>
<h1>${escapeHtml(view.profile.name)}</h1>
${books}
<section class="appendix">
<h2>Appendix: visible wiki</h2>
${entities || '<p>No visible entries.</p>'}
</section>
</body>
</html>`;
}

function plain(value: string): string {
  return value
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

export function buildReaderPdf(view: ReaderView): Uint8Array {
  const blocks: Array<{ heading?: string; text?: string }> = [];
  for (const book of view.books) {
    blocks.push({ heading: book.title });
    for (const chapter of book.chapters) {
      blocks.push({ heading: chapter.title, text: plain(chapter.content) });
      for (const scene of chapter.scenes) {
        blocks.push({ heading: scene.title, text: plain(scene.content) });
      }
    }
  }
  blocks.push({ heading: 'Appendix: visible wiki' });
  for (const entity of view.entities) {
    const fields = entity.fields
      .filter((field) => field.value !== null && field.value !== undefined)
      .map(
        (field) =>
          `${field.label}: ${
            typeof field.value === 'string' ? field.value : JSON.stringify(field.value)
          }`,
      )
      .join('\n');
    blocks.push({
      heading: entity.name,
      text: [entity.typeName, entity.summary, fields].filter(Boolean).join('\n'),
    });
  }
  return buildTextPdf(view.profile.name, blocks);
}

export function downloadReaderFile(
  content: BlobPart,
  type: string,
  name: string,
): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
