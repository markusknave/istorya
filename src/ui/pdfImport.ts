import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

interface TextFragment {
  text: string;
  x: number;
  y: number;
  height: number;
}

function isTextItem(value: unknown): value is {
  str: string;
  transform: number[];
  height: number;
} {
  if (!value || typeof value !== 'object') {
    return false;
  }
  if (!('str' in value) || typeof value.str !== 'string') {
    return false;
  }
  if (!('transform' in value) || !Array.isArray(value.transform)) {
    return false;
  }
  return 'height' in value && typeof value.height === 'number';
}

function fragmentsToMarkdown(fragments: TextFragment[]): string {
  if (fragments.length === 0) {
    return '';
  }
  const sorted = [...fragments].sort((left, right) => right.y - left.y || left.x - right.x);
  const lines: Array<{ y: number; height: number; text: string }> = [];
  for (const fragment of sorted) {
    const previous = lines[lines.length - 1];
    if (previous && Math.abs(previous.y - fragment.y) <= Math.max(2, fragment.height * 0.4)) {
      previous.text = `${previous.text} ${fragment.text}`.replace(/\s+/g, ' ').trim();
      previous.height = Math.max(previous.height, fragment.height);
    } else {
      lines.push({
        y: fragment.y,
        height: fragment.height,
        text: fragment.text.trim(),
      });
    }
  }
  const sizes = lines.map((line) => line.height).sort((left, right) => left - right);
  const median = sizes[Math.floor(sizes.length / 2)] ?? 11;
  return lines
    .map((line, index) => {
      const previous = lines[index - 1];
      const gap = previous ? previous.y - line.y : 0;
      const blank = previous && gap > Math.max(previous.height, line.height) * 1.6 ? '\n' : '';
      const heading = line.height > median * 1.35 ? '# ' : '';
      return `${blank}${heading}${line.text}`;
    })
    .join('\n')
    .trim();
}

export async function pdfToMarkdown(bytes: ArrayBuffer): Promise<string> {
  const task = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
  });
  const document = await task.promise;
  try {
    const pages: string[] = [];
    for (let number = 1; number <= document.numPages; number += 1) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      const fragments: TextFragment[] = [];
      for (const item of content.items) {
        if (!isTextItem(item)) {
          continue;
        }
        fragments.push({
          text: item.str,
          x: item.transform[4] ?? 0,
          y: item.transform[5] ?? 0,
          height: item.height || 11,
        });
      }
      pages.push(fragmentsToMarkdown(fragments));
    }
    return pages.filter(Boolean).join('\n\n');
  } finally {
    await task.destroy();
  }
}
