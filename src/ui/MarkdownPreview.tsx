import type { ReactNode } from 'react';
import type { EntitySummary } from '../platform/types';
import {
  blockText,
  parseMarkdownBlocks,
  type MarkdownBlock,
} from './markdownBlocks';

interface Props {
  content: string;
  entities: EntitySummary[];
  onOpenEntity: (entityId: string) => void;
  staticLinks?: boolean;
}

const LINK_PATTERN = /\[([^\]]*)\]\(([^)\s]+)\)/g;
const EMPHASIS_PATTERN = /(\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*|`[^`]+`)/g;

function renderEmphasis(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(EMPHASIS_PATTERN)) {
    const start = match.index ?? 0;
    if (start > last) {
      nodes.push(text.slice(last, start));
    }
    const token = match[0];
    const key = `${keyPrefix}-e${index}`;
    if (token.startsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('~~')) {
      nodes.push(<del key={key}>{token.slice(2, -2)}</del>);
    } else if (token.startsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    last = start + token.length;
    index += 1;
  }
  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return nodes;
}

function renderInline(
  text: string,
  entities: EntitySummary[],
  onOpenEntity: (entityId: string) => void,
  keyPrefix: string,
  staticLinks = false,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(LINK_PATTERN)) {
    const start = match.index ?? 0;
    if (start > last) {
      nodes.push(...renderEmphasis(text.slice(last, start), `${keyPrefix}-${index}`));
    }
    const label = match[1] ?? '';
    const href = match[2] ?? '';
    const key = `${keyPrefix}-l${index}`;
    if (href.startsWith('istorya://entity/')) {
      const entityId = href.slice('istorya://entity/'.length);
      const entity = entities.find((item) => item.id === entityId);
      if (entity) {
        if (staticLinks) {
          nodes.push(
            <a key={key} href={href}>
              {label || entity.name}
            </a>,
          );
        } else {
          nodes.push(
            <button
              key={key}
              type="button"
              className="preview-entity-link"
              onClick={() => onOpenEntity(entityId)}
            >
              {label || entity.name}
            </button>,
          );
        }
      } else {
        nodes.push(
          <span key={key} className="preview-missing-link">
            {label || href}
          </span>,
        );
      }
    } else if (href.startsWith('http://') || href.startsWith('https://')) {
      nodes.push(
        <a key={key} href={href} target="_blank" rel="noreferrer">
          {label || href}
        </a>,
      );
    } else {
      nodes.push(<span key={key}>{label || href}</span>);
    }
    last = start + match[0].length;
    index += 1;
  }
  if (last < text.length) {
    nodes.push(...renderEmphasis(text.slice(last), `${keyPrefix}-tail`));
  }
  return nodes;
}

function renderBlock(
  block: MarkdownBlock,
  index: number,
  entities: EntitySummary[],
  onOpenEntity: (entityId: string) => void,
  staticLinks: boolean,
): ReactNode {
  const key = `block-${index}`;
  if (block.kind === 'blank') {
    return null;
  }
  if (block.kind === 'heading') {
    const children = renderInline(blockText(block), entities, onOpenEntity, key, staticLinks);
    const level = block.level ?? 1;
    if (level === 1) {
      return <h1 key={key}>{children}</h1>;
    }
    if (level === 2) {
      return <h2 key={key}>{children}</h2>;
    }
    if (level === 3) {
      return <h3 key={key}>{children}</h3>;
    }
    if (level === 4) {
      return <h4 key={key}>{children}</h4>;
    }
    if (level === 5) {
      return <h5 key={key}>{children}</h5>;
    }
    return <h6 key={key}>{children}</h6>;
  }
  if (block.kind === 'paragraph') {
    const text = block.source.replace(/\r?\n/g, ' ').trim();
    return <p key={key}>{renderInline(text, entities, onOpenEntity, key, staticLinks)}</p>;
  }
  if (block.kind === 'list') {
    const lines = block.source.split(/\r?\n/).filter((line) => line.trim() !== '');
    const ordered = /^\s*\d+\.\s+/.test(lines[0] ?? '');
    const items = lines.map((line, itemIndex) => {
      const text = line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '');
      return (
        <li key={`${key}-item-${itemIndex}`}>
          {renderInline(text, entities, onOpenEntity, `${key}-${itemIndex}`, staticLinks)}
        </li>
      );
    });
    if (ordered) {
      return <ol key={key}>{items}</ol>;
    }
    return <ul key={key}>{items}</ul>;
  }
  if (block.kind === 'quote') {
    const lines = blockText(block).split(/\r?\n/);
    return (
      <blockquote key={key}>
        {lines.map((line, lineIndex) => (
          <span key={`${key}-line-${lineIndex}`}>
            {renderInline(line, entities, onOpenEntity, `${key}-${lineIndex}`, staticLinks)}
            {lineIndex < lines.length - 1 ? <br /> : null}
          </span>
        ))}
      </blockquote>
    );
  }
  if (block.kind === 'table') {
    const rows = block.source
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
    const header = rows[0];
    if (!header) {
      return null;
    }
    const body = rows
      .slice(1)
      .filter(
        (row) => !row.every((cell) => /^:?-{3,}:?$/.test(cell)),
      );
    return (
      <table key={key}>
        <thead>
          <tr>
            {header.map((cell, cellIndex) => (
              <th key={`${key}-h-${cellIndex}`}>
                {renderInline(
                  cell,
                  entities,
                  onOpenEntity,
                  `${key}-h-${cellIndex}`,
                  staticLinks,
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={`${key}-r-${rowIndex}`}>
              {row.map((cell, cellIndex) => (
                <td key={`${key}-r-${rowIndex}-${cellIndex}`}>
                  {renderInline(
                    cell,
                    entities,
                    onOpenEntity,
                    `${key}-r-${rowIndex}-${cellIndex}`,
                    staticLinks,
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (block.kind === 'code') {
    const lines = block.source.split(/\r?\n/);
    if (lines[0]?.trimStart().startsWith('```') || lines[0]?.trimStart().startsWith('~~~')) {
      lines.shift();
    }
    if (lines[lines.length - 1]?.trimStart().startsWith('```') || lines[lines.length - 1]?.trimStart().startsWith('~~~')) {
      lines.pop();
    }
    return (
      <pre key={key}>
        <code>{lines.join('\n')}</code>
      </pre>
    );
  }
  return (
    <pre key={key} className="markdown-raw">
      <code>{block.source.trimEnd()}</code>
    </pre>
  );
}

export function MarkdownPreview({
  content,
  entities,
  onOpenEntity,
  staticLinks = false,
}: Props) {
  const blocks = parseMarkdownBlocks(content);
  const renderable = blocks.filter((block) => block.kind !== 'blank');

  if (renderable.length === 0) {
    return (
      <div className="markdown-preview" aria-label="Markdown preview">
        <p className="hint">Nothing to preview yet.</p>
      </div>
    );
  }

  return (
    <div className="markdown-preview" aria-label="Markdown preview">
      {blocks.map((block, index) =>
        renderBlock(block, index, entities, onOpenEntity, staticLinks),
      )}
    </div>
  );
}
