function escapeText(value: string): string {
  return value.replace(/([\\*_`[\]])/g, '\\$1');
}

function codeSpan(value: string): string {
  const longest = Math.max(
    0,
    ...Array.from(value.matchAll(/`+/g), (match) => match[0].length),
  );
  const fence = '`'.repeat(longest + 1);
  const padded =
    value.startsWith('`') ||
    value.endsWith('`') ||
    value.startsWith(' ') ||
    value.endsWith(' ')
      ? ` ${value} `
      : value;
  return `${fence}${padded}${fence}`;
}

function inline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeText(node.textContent ?? '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }
  const element = node as HTMLElement;
  const children = Array.from(element.childNodes).map(inline).join('');
  const tag = element.tagName.toLowerCase();
  if (tag === 'strong' || tag === 'b') {
    return `**${children}**`;
  }
  if (tag === 'em' || tag === 'i') {
    return `*${children}*`;
  }
  if (tag === 'del' || tag === 's' || tag === 'strike') {
    return `~~${children}~~`;
  }
  if (tag === 'code') {
    return codeSpan(element.textContent ?? '');
  }
  if (tag === 'a') {
    const href = element.getAttribute('href') ?? '';
    return href ? `[${children || href}](${href})` : children;
  }
  if (tag === 'img') {
    const alt = element.getAttribute('alt') ?? '';
    const src = element.getAttribute('src') ?? '';
    return src ? `![${alt}](${src})` : '';
  }
  if (tag === 'br') {
    return '\n';
  }
  return children;
}

function blockOf(element: HTMLElement): string {
  const tag = element.tagName.toLowerCase();
  const heading = /^h([1-6])$/.exec(tag);
  if (heading) {
    return `${'#'.repeat(Number(heading[1]))} ${inline(element).trim()}\n\n`;
  }
  if (tag === 'p') {
    return `${inline(element).trim()}\n\n`;
  }
  if (tag === 'ul' || tag === 'ol') {
    const ordered = tag === 'ol';
    const items = Array.from(element.children)
      .filter((child) => child.tagName.toLowerCase() === 'li')
      .map((child, index) => {
        const marker = ordered ? `${index + 1}.` : '-';
        return `${marker} ${inline(child).trim()}\n`;
      });
    return `${items.join('')}\n`;
  }
  if (tag === 'blockquote') {
    const content = Array.from(element.childNodes)
      .map((child) =>
        child.nodeType === Node.ELEMENT_NODE
          ? blockOf(child as HTMLElement)
          : inline(child),
      )
      .join('')
      .trim();
    return `${content
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n')}\n\n`;
  }
  if (tag === 'pre') {
    const text = element.textContent ?? '';
    return `\`\`\`\n${text.trimEnd()}\n\`\`\`\n\n`;
  }
  if (tag === 'hr') {
    return '---\n\n';
  }
  if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main') {
    return Array.from(element.childNodes)
      .map((child) =>
        child.nodeType === Node.ELEMENT_NODE
          ? blockOf(child as HTMLElement)
          : inline(child),
      )
      .join('');
  }
  return `${inline(element).trim()}\n\n`;
}

export function htmlToMarkdown(html: string): string {
  const documentNode = new DOMParser().parseFromString(html, 'text/html');
  const body = documentNode.body;
  if (!body) {
    return '';
  }
  const markdown = Array.from(body.childNodes)
    .map((child) =>
      child.nodeType === Node.ELEMENT_NODE
        ? blockOf(child as HTMLElement)
        : inline(child),
    )
    .join('');
  return `${markdown.replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
