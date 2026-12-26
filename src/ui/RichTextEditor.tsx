import { useRef } from 'react';
import type { EntitySummary } from '../platform/types';
import { MarkdownPreview } from './MarkdownPreview';
import { matchesShortcut } from './shortcuts';
import {
  blockText,
  parseMarkdownBlocks,
  replaceBlockSource,
  serializeMarkdownBlocks,
} from './markdownBlocks';

interface Props {
  content: string;
  entities: EntitySummary[];
  onOpenEntity: (entityId: string) => void;
  onChange: (content: string) => void;
  onSave: (content: string) => void;
  linkEntityId: string;
  typewriter: boolean;
  focusHighlight: boolean;
  saveShortcut: string;
  boldShortcut: string;
  italicShortcut: string;
  linkShortcut: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeHref(value: string): string | null {
  if (/^https?:\/\//.test(value) || value.startsWith('istorya://entity/')) {
    return value;
  }
  return null;
}

export function inlineMarkdownToHtml(text: string): string {
  const code: string[] = [];
  const escaped: string[] = [];
  let html = escapeHtml(text).replace(/\r?\n/g, '<br>');
  let protectedHtml = '';
  for (let index = 0; index < html.length; ) {
    if (html[index] !== '`') {
      protectedHtml += html[index];
      index += 1;
      continue;
    }
    let run = 1;
    while (html[index + run] === '`') {
      run += 1;
    }
    const fence = '`'.repeat(run);
    const close = html.indexOf(fence, index + run);
    if (close < 0) {
      protectedHtml += html.slice(index, index + run);
      index += run;
      continue;
    }
    let value = html.slice(index + run, close);
    if (value.startsWith(' ') && value.endsWith(' ') && value.trim() !== '') {
      value = value.slice(1, -1);
    }
    code.push(`<code>${value}</code>`);
    protectedHtml += `\u0000${code.length - 1}\u0000`;
    index = close + run;
  }
  html = protectedHtml;
  html = html.replace(/\\([\\`*_[\]~#>\-+.])/g, (_match, value: string) => {
    escaped.push(value);
    return `\u0001${escaped.length - 1}\u0001`;
  });
  html = html.replace(
    /\[([^\]]*)\]\(([^)\s]+)\)/g,
    (_match, label: string, href: string) => {
      const safe = safeHref(href);
      if (!safe) {
        return label || href;
      }
      const entityId = safe.startsWith('istorya://entity/')
        ? safe.slice('istorya://entity/'.length)
        : '';
      const attributes = entityId
        ? ` data-entity-id="${escapeHtml(entityId)}"`
        : ' rel="noreferrer" target="_blank"';
      return `<a href="${escapeHtml(safe)}"${attributes}>${label || escapeHtml(href)}</a>`;
    },
  );
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return html
    .replace(/\u0000(\d+)\u0000/g, (_match, index: string) => {
      return code[Number(index)] ?? '';
    })
    .replace(/\u0001(\d+)\u0001/g, (_match, index: string) => {
      return escaped[Number(index)] ?? '';
    });
}

function tableRows(source: string): string[][] {
  return source
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line) =>
      line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim()),
    );
}

function isSeparatorRow(row: string[]): boolean {
  return row.length > 0 && row.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function escapeMarkdownText(value: string): string {
  return value.replace(/([\\*_`[\]~])/g, '\\$1');
}

function escapeBlockStarts(value: string): string {
  return value
    .replace(/^(\s*)([#>+\-])(?=\s|$)/gm, '$1\\$2')
    .replace(/^(\s*)(\d+)\.(?=\s|$)/gm, '$1$2\\.');
}

function nodeToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeMarkdownText(node.textContent ?? '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }
  const element = node as HTMLElement;
  const children = Array.from(element.childNodes).map(nodeToMarkdown).join('');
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
    const value = element.textContent ?? '';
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
  if (tag === 'a') {
    const href = element.getAttribute('href') ?? '';
    return `[${children || href}](${href})`;
  }
  if (tag === 'br') {
    return '\n';
  }
  if (tag === 'li') {
    return `- ${children}\n`;
  }
  if (tag === 'div' || tag === 'p') {
    return `${children}\n`;
  }
  return children;
}

export function inlineHtmlToMarkdown(html: string): string {
  const container = document.createElement('div');
  container.innerHTML = html;
  return Array.from(container.childNodes)
    .map(nodeToMarkdown)
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function RichTextEditor({
  content,
  entities,
  onOpenEntity,
  onChange,
  onSave,
  linkEntityId,
  typewriter,
  focusHighlight,
  saveShortcut,
  boldShortcut,
  italicShortcut,
  linkShortcut,
}: Props) {
  const blocks = parseMarkdownBlocks(content);
  const activeRef = useRef<{ index: number; element: HTMLElement } | null>(null);
  const suppressBlurRef = useRef(false);

  const rememberActive = (index: number, element: HTMLElement) => {
    activeRef.current = { index, element };
  };

  const openLink = (event: React.MouseEvent<HTMLElement>) => {
    const link = (event.target as HTMLElement).closest('a[data-entity-id]');
    if (link) {
      event.preventDefault();
      onOpenEntity(link.getAttribute('data-entity-id') ?? '');
    }
  };

  const contentFor = (index: number, element: HTMLElement) => {
    const block = blocks[index];
    if (!block || !block.editable) {
      return content;
    }
    if (block.kind === 'quote') {
      const lines = inlineHtmlToMarkdown(element.innerHTML).split('\n');
      const quote = lines
        .map((line) => (line ? `> ${escapeBlockStarts(line)}` : '>'))
        .join('\n');
      return serializeMarkdownBlocks(replaceBlockSource(blocks, index, quote));
    }
    if (block.kind === 'list') {
      const list = element.matches('ul,ol')
        ? element
        : element.closest('ul,ol');
      const ordered = list?.tagName.toLowerCase() === 'ol';
      const sourceLines = block.source
        .split(/\r?\n/)
        .filter((line) => line.trim() !== '');
      const marker = /^\s*([-*+]|\d+\.)\s+/.exec(sourceLines[0] ?? '')?.[1] ?? '-';
      const start = ordered ? Number.parseInt(marker, 10) || 1 : 1;
      const items = Array.from(list?.children ?? []).map((item, itemIndex) => {
        const text = escapeBlockStarts(
          inlineHtmlToMarkdown((item as HTMLElement).innerHTML),
        );
        return ordered ? `${start + itemIndex}. ${text}` : `${marker} ${text}`;
      });
      return serializeMarkdownBlocks(
        replaceBlockSource(blocks, index, items.join('\n')),
      );
    }
    if (block.kind === 'table') {
      const table = element.closest('table');
      if (!table) {
        return content;
      }
      const rows = Array.from(table.rows).map((row) =>
        Array.from(row.cells).map((cell) =>
          inlineHtmlToMarkdown(cell.innerHTML),
        ),
      );
      const sourceRows = tableRows(block.source);
      const originalSeparator = sourceRows[1];
      const separator =
        originalSeparator &&
        isSeparatorRow(originalSeparator) &&
        originalSeparator.length === (rows[0]?.length ?? 0)
          ? originalSeparator
          : (rows[0] ?? []).map(() => '---');
      const markdown = [rows[0] ?? [], separator, ...rows.slice(1)]
        .map((row) => `| ${row.join(' | ')} |`)
        .join('\n');
      return serializeMarkdownBlocks(
        replaceBlockSource(blocks, index, markdown),
      );
    }
    if (block.kind === 'code') {
      const sourceLines = block.source.split(/\r?\n/);
      const opening = sourceLines[0]?.trimEnd() || '```';
      const closing = sourceLines[sourceLines.length - 1]?.trim() || '```';
      const code = element.textContent ?? '';
      return serializeMarkdownBlocks(
        replaceBlockSource(blocks, index, `${opening}\n${code}\n${closing}`),
      );
    }
    const markdown = escapeBlockStarts(
      inlineHtmlToMarkdown(element.innerHTML),
    );
    const prefix =
      block.kind === 'heading' ? `${'#'.repeat(block.level ?? 1)} ` : '';
    return serializeMarkdownBlocks(
      replaceBlockSource(blocks, index, `${prefix}${markdown}`),
    );
  };

  const commit = (index: number, element: HTMLElement) => {
    if (suppressBlurRef.current) {
      suppressBlurRef.current = false;
      return;
    }
    const next = contentFor(index, element);
    if (next !== content) {
      onChange(next);
    }
  };

  const activeElement = () => {
    const active = activeRef.current;
    active?.element.focus();
    return active;
  };

  const syncActive = () => {
    const active = activeRef.current;
    if (active) {
      commit(active.index, active.element);
    }
  };

  const runCommand = (command: string) => {
    activeElement();
    document.execCommand(command);
    syncActive();
  };

  const wrapSelection = (
    tag: 'code' | 'a',
    fallback: string,
    attributes: Record<string, string> = {},
  ) => {
    const active = activeElement();
    if (!active) {
      return;
    }
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      return;
    }
    const range = selection.getRangeAt(0);
    const wrapper = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) {
      wrapper.setAttribute(name, value);
    }
    if (range.collapsed) {
      wrapper.textContent = fallback;
      range.insertNode(wrapper);
    } else {
      try {
        range.surroundContents(wrapper);
      } catch {
        return;
      }
    }
    selection.removeAllRanges();
    const nextRange = document.createRange();
    nextRange.selectNodeContents(wrapper);
    selection.addRange(nextRange);
    syncActive();
  };

  const applyEntityLink = () => {
    const entity = entities.find((item) => item.id === linkEntityId);
    if (!entity) {
      return;
    }
    wrapSelection('a', entity.name, {
      href: `istorya://entity/${entity.id}`,
      'data-entity-id': entity.id,
    });
  };

  const addTableRow = (index: number) => {
    const block = blocks[index];
    if (!block || block.kind !== 'table') {
      return;
    }
    const rows = tableRows(block.source);
    const width = rows[0]?.length ?? 1;
    const source = [...rows, Array.from({ length: width }, () => '')]
      .map((row) => `| ${row.join(' | ')} |`)
      .join('\n');
    onChange(serializeMarkdownBlocks(replaceBlockSource(blocks, index, source)));
  };

  const addTableColumn = (index: number) => {
    const block = blocks[index];
    if (!block || block.kind !== 'table') {
      return;
    }
    const rows = tableRows(block.source).map((row) =>
      isSeparatorRow(row) ? [...row, '---'] : [...row, ''],
    );
    const source = rows.map((row) => `| ${row.join(' | ')} |`).join('\n');
    onChange(serializeMarkdownBlocks(replaceBlockSource(blocks, index, source)));
  };

  const activeCellFor = (table: HTMLTableElement) => {
    const active = activeRef.current?.element;
    return active && active.closest('table') === table
      ? (active.closest('td,th') as HTMLTableCellElement | null)
      : null;
  };

  const deleteTableRow = (index: number, table: HTMLTableElement) => {
    const block = blocks[index];
    if (!block || block.kind !== 'table') {
      return;
    }
    const cell = activeCellFor(table);
    const row = cell?.closest('tr');
    const rowIndex = row ? Array.from(table.rows).indexOf(row) : -1;
    if (rowIndex <= 0) {
      return;
    }
    const rows = tableRows(block.source);
    rows.splice(rowIndex + 1, 1);
    const source = rows.map((entry) => `| ${entry.join(' | ')} |`).join('\n');
    onChange(serializeMarkdownBlocks(replaceBlockSource(blocks, index, source)));
  };

  const deleteTableColumn = (index: number, table: HTMLTableElement) => {
    const block = blocks[index];
    if (!block || block.kind !== 'table') {
      return;
    }
    const cell = activeCellFor(table);
    if (!cell || (table.rows[0]?.cells.length ?? 0) <= 1) {
      return;
    }
    const column = cell.cellIndex;
    const rows = tableRows(block.source).map((row) =>
      row.filter((_value, rowIndex) => rowIndex !== column),
    );
    const source = rows.map((entry) => `| ${entry.join(' | ')} |`).join('\n');
    onChange(serializeMarkdownBlocks(replaceBlockSource(blocks, index, source)));
  };

  const handleKeyDown = (
    index: number,
    element: HTMLElement,
    event: React.KeyboardEvent<HTMLElement>,
  ) => {
    const block = blocks[index];
    if (block?.kind === 'list') {
      const list = element.closest('ul,ol') as HTMLElement | null;
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        suppressBlurRef.current = true;
        const item = document.createElement('li');
        item.className = 'rich-editable';
        item.contentEditable = 'true';
        item.addEventListener('blur', () => commit(index, item));
        item.addEventListener('keydown', (nativeEvent) => {
          if (matchesShortcut(nativeEvent, saveShortcut)) {
            nativeEvent.preventDefault();
            const next = contentFor(index, item);
            onChange(next);
            onSave(next);
          }
        });
        element.after(item);
        item.focus();
        rememberActive(index, item);
        return;
      }
      if (
        event.key === 'Backspace' &&
        !event.shiftKey &&
        (element.textContent ?? '') === ''
      ) {
        event.preventDefault();
        if (list) {
          const ordered = list.tagName.toLowerCase() === 'ol';
          const items = Array.from(list.children)
            .filter((item) => item !== element)
            .map((item, itemIndex) => {
              const text = inlineHtmlToMarkdown((item as HTMLElement).innerHTML);
              return ordered ? `${itemIndex + 1}. ${text}` : `- ${text}`;
            });
          onChange(
            serializeMarkdownBlocks(
              replaceBlockSource(blocks, index, items.join('\n')),
            ),
          );
        }
        return;
      }
    }
    if (matchesShortcut(event, boldShortcut)) {
      event.preventDefault();
      document.execCommand('bold');
      commit(index, element);
      return;
    }
    if (matchesShortcut(event, italicShortcut)) {
      event.preventDefault();
      document.execCommand('italic');
      commit(index, element);
      return;
    }
    if (matchesShortcut(event, linkShortcut)) {
      event.preventDefault();
      applyEntityLink();
      return;
    }
    if (matchesShortcut(event, saveShortcut)) {
      event.preventDefault();
      event.stopPropagation();
      const next = contentFor(index, element);
      onChange(next);
      onSave(next);
    }
  };

  const toolbarButton = (
    label: string,
    action: () => void,
    disabled = false,
  ) => (
    <button
      type="button"
      className="button button-small button-quiet"
      onMouseDown={(event) => event.preventDefault()}
      onClick={action}
      disabled={disabled}
    >
      {label}
    </button>
  );

  return (
    <div className="rich-text-shell">
      <div
        className="format-toolbar"
        role="toolbar"
        aria-label="Rich text formatting"
      >
        {toolbarButton('Bold', () => runCommand('bold'))}
        {toolbarButton('Italic', () => runCommand('italic'))}
        {toolbarButton('Strikethrough', () => runCommand('strikeThrough'))}
        {toolbarButton('Inline code', () => wrapSelection('code', 'code'))}
        {toolbarButton('Entity link', applyEntityLink, !linkEntityId)}
        {toolbarButton('Clear formatting', () => runCommand('removeFormat'))}
      </div>
      <div
        className={`rich-text-editor ${focusHighlight ? 'is-focus-highlight' : ''}`}
        aria-label="Rich text editor"
        onKeyUp={() => {
          if (!typewriter) {
            return;
          }
          const host = activeRef.current?.element.closest(
            '.rich-text-editor',
          ) as HTMLElement | null;
          const selection = window.getSelection();
          if (!host || !selection || selection.rangeCount === 0) {
            return;
          }
          const rect = selection.getRangeAt(0).getBoundingClientRect();
          const hostRect = host.getBoundingClientRect();
          host.scrollTop += rect.top - hostRect.top - host.clientHeight / 2;
        }}
      >
      {blocks.map((block, index) => {
        if (block.kind === 'blank') {
          return null;
        }
        if (block.kind === 'paragraph') {
          return (
            <p
              key={`rich-${index}`}
              className="rich-editable"
              contentEditable
              suppressContentEditableWarning
              spellCheck
              dangerouslySetInnerHTML={{
                __html: inlineMarkdownToHtml(blockText(block)),
              }}
              onFocus={(event) => rememberActive(index, event.currentTarget)}
              onBlur={(event) => commit(index, event.currentTarget)}
              onKeyDown={(event) =>
                handleKeyDown(index, event.currentTarget, event)
              }
              onClick={openLink}
            />
          );
        }
        if (block.kind === 'heading') {
          const level = block.level ?? 1;
          const Tag =
            level === 1
              ? 'h1'
              : level === 2
                ? 'h2'
                : level === 3
                  ? 'h3'
                  : level === 4
                    ? 'h4'
                    : level === 5
                      ? 'h5'
                      : 'h6';
          return (
            <Tag
              key={`rich-${index}`}
              className="rich-editable"
              contentEditable
              suppressContentEditableWarning
              spellCheck
              dangerouslySetInnerHTML={{
                __html: inlineMarkdownToHtml(blockText(block)),
              }}
              onFocus={(event) => rememberActive(index, event.currentTarget)}
              onBlur={(event) => commit(index, event.currentTarget)}
              onKeyDown={(event) =>
                handleKeyDown(index, event.currentTarget, event)
              }
              onClick={openLink}
            />
          );
        }
        if (block.kind === 'quote') {
          return (
            <blockquote
              key={`rich-${index}`}
              className="rich-editable"
              contentEditable
              suppressContentEditableWarning
              spellCheck
              dangerouslySetInnerHTML={{
                __html: inlineMarkdownToHtml(blockText(block)),
              }}
              onFocus={(event) => rememberActive(index, event.currentTarget)}
              onBlur={(event) => commit(index, event.currentTarget)}
              onKeyDown={(event) =>
                handleKeyDown(index, event.currentTarget, event)
              }
              onClick={openLink}
            />
          );
        }
        if (block.kind === 'list') {
          const lines = block.source
            .split(/\r?\n/)
            .filter((line) => line.trim() !== '');
          const ordered = /^\s*\d+\.\s+/.test(lines[0] ?? '');
          const start = Number.parseInt(
            /^\s*(\d+)\.\s+/.exec(lines[0] ?? '')?.[1] ?? '1',
            10,
          );
          const items = lines.map((line, itemIndex) => (
            <li
              key={`rich-${index}-item-${itemIndex}`}
              className="rich-editable"
              contentEditable
              suppressContentEditableWarning
              spellCheck
              dangerouslySetInnerHTML={{
                __html: inlineMarkdownToHtml(
                  line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, ''),
                ),
              }}
              onFocus={(event) => rememberActive(index, event.currentTarget)}
              onBlur={(event) => commit(index, event.currentTarget)}
              onKeyDown={(event) =>
                handleKeyDown(index, event.currentTarget, event)
              }
              onClick={openLink}
            />
          ));
          return ordered ? (
            <ol key={`rich-${index}`} className="rich-list" start={start}>
              {items}
            </ol>
          ) : (
            <ul key={`rich-${index}`} className="rich-list">
              {items}
            </ul>
          );
        }
        if (block.kind === 'table') {
          const rows = tableRows(block.source);
          const header = rows[0] ?? [];
          const body = rows
            .slice(1)
            .filter((row) => !isSeparatorRow(row));
          return (
            <div key={`rich-${index}`} className="rich-table-block">
              <div className="rich-table-actions">
                <button
                  type="button"
                  className="button button-small button-quiet"
                  onClick={() => addTableRow(index)}
                >
                  Add row
                </button>
                <button
                  type="button"
                  className="button button-small button-quiet"
                  onClick={() => addTableColumn(index)}
                >
                  Add column
                </button>
                <button
                  type="button"
                  className="button button-small button-quiet"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={(event) => {
                    const table = event.currentTarget
                      .closest('.rich-table-block')
                      ?.querySelector('table');
                    if (table) {
                      deleteTableRow(index, table);
                    }
                  }}
                >
                  Delete row
                </button>
                <button
                  type="button"
                  className="button button-small button-quiet"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={(event) => {
                    const table = event.currentTarget
                      .closest('.rich-table-block')
                      ?.querySelector('table');
                    if (table) {
                      deleteTableColumn(index, table);
                    }
                  }}
                >
                  Delete column
                </button>
              </div>
            <table className="rich-table">
              <thead>
                <tr>
                  {header.map((cell, cellIndex) => (
                    <th
                      key={`rich-${index}-h-${cellIndex}`}
                      contentEditable
                      suppressContentEditableWarning
                      onFocus={(event) =>
                        rememberActive(index, event.currentTarget)
                      }
                      onBlur={(event) => commit(index, event.currentTarget)}
                      onKeyDown={(event) =>
                        handleKeyDown(index, event.currentTarget, event)
                      }
                      onClick={openLink}
                      dangerouslySetInnerHTML={{
                        __html: inlineMarkdownToHtml(cell),
                      }}
                    />
                  ))}
                </tr>
              </thead>
              <tbody>
                {body.map((row, rowIndex) => (
                  <tr key={`rich-${index}-r-${rowIndex}`}>
                    {row.map((cell, cellIndex) => (
                      <td
                        key={`rich-${index}-r-${rowIndex}-${cellIndex}`}
                        contentEditable
                        suppressContentEditableWarning
                        onFocus={(event) =>
                          rememberActive(index, event.currentTarget)
                        }
                        onBlur={(event) => commit(index, event.currentTarget)}
                        onKeyDown={(event) =>
                          handleKeyDown(index, event.currentTarget, event)
                        }
                        onClick={openLink}
                        dangerouslySetInnerHTML={{
                          __html: inlineMarkdownToHtml(cell),
                        }}
                      />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          );
        }
        if (block.kind === 'code') {
          const lines = block.source.split(/\r?\n/);
          if (
            lines[0]?.trimStart().startsWith('```') ||
            lines[0]?.trimStart().startsWith('~~~')
          ) {
            lines.shift();
          }
          while (lines.length > 0 && lines[lines.length - 1] === '') {
            lines.pop();
          }
          if (
            lines[lines.length - 1]?.trimStart().startsWith('```') ||
            lines[lines.length - 1]?.trimStart().startsWith('~~~')
          ) {
            lines.pop();
          }
          return (
            <pre key={`rich-${index}`} className="rich-code">
              <code
                contentEditable
                suppressContentEditableWarning
                onFocus={(event) => rememberActive(index, event.currentTarget)}
                onBlur={(event) => commit(index, event.currentTarget)}
                onKeyDown={(event) =>
                  handleKeyDown(index, event.currentTarget, event)
                }
              >
                {lines.join('\n')}
              </code>
            </pre>
          );
        }
        return (
          <div
            key={`rich-${index}`}
            className="rich-static"
            contentEditable={false}
            onClick={openLink}
          >
            <MarkdownPreview
              content={block.source}
              entities={entities}
              onOpenEntity={onOpenEntity}
            />
          </div>
        );
      })}
      </div>
    </div>
  );
}
