import { expect, test } from '@playwright/test';
import {
  parseMarkdownBlocks,
  replaceBlockSource,
  serializeMarkdownBlocks,
} from '../src/ui/markdownBlocks';

test('Markdown block parser round-trips supported and unsupported syntax', () => {
  const source =
    '# Title\n\nParagraph with **bold**.\n\n- one\n- two\n\n> quote\n\n```\ncode\n```\n\n| a | b |\n| - | - |\n\n<div>raw</div>\n';
  const blocks = parseMarkdownBlocks(source);
  expect(serializeMarkdownBlocks(blocks)).toBe(source);
  expect(blocks.map((block) => block.kind)).toEqual([
    'heading',
    'blank',
    'paragraph',
    'blank',
    'list',
    'blank',
    'quote',
    'blank',
    'code',
    'blank',
    'table',
    'blank',
    'html',
  ]);
  expect(blocks.find((block) => block.kind === 'heading')?.level).toBe(1);
  expect(blocks.slice(10, 13).map((block) => block.editable)).toEqual([
    true,
    false,
    false,
  ]);
});

test('editable blocks can be replaced without touching read-only blocks', () => {
  const blocks = parseMarkdownBlocks('One.\n\n<div>raw</div>\n');
  const paragraphIndex = blocks.findIndex((block) => block.kind === 'paragraph');
  const htmlIndex = blocks.findIndex((block) => block.kind === 'html');
  const edited = replaceBlockSource(blocks, paragraphIndex, 'Two.');
  expect(serializeMarkdownBlocks(edited)).toBe('Two.\n\n<div>raw</div>\n');
  expect(() => replaceBlockSource(blocks, htmlIndex, '<div>other</div>')).toThrow(
    'Markdown block html is read-only',
  );
});

test('block replacement preserves CRLF line endings', () => {
  const blocks = parseMarkdownBlocks('One.\r\n\r\n| a |\r\n');
  const paragraphIndex = blocks.findIndex((block) => block.kind === 'paragraph');
  const edited = replaceBlockSource(
    blocks,
    paragraphIndex,
    'Line one.\nLine two.',
  );
  expect(serializeMarkdownBlocks(edited)).toBe(
    'Line one.\r\nLine two.\r\n\r\n| a |\r\n',
  );
});
