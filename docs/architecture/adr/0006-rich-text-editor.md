# ADR 0006: Markdown-first rich-text editing

Status: Proposed. This decision does not authorize a stack change or a new
runtime dependency. The project owner must approve implementation.

## Context

Manuscripts are Markdown files and must remain readable in ordinary editors. The
writing surface is currently a plain textarea with a formatting toolbar,
shortcuts, and a read-only Markdown preview. Phase 2 requires rich-text editing
without requiring authors to type Markdown syntax.

A WYSIWYG editor that stores HTML would break the storage contract. A direct
contenteditable bound to Markdown text risks silent data loss for syntax the
editor does not understand, including tables, footnotes, nested lists, and raw
HTML.

## Decision

Keep Markdown as the only manuscript source of truth. Add a separate rich-text
mode built on an explicit document model:

1. Parse Markdown into blocks while retaining each block's original source.
2. Render supported blocks as editable nodes: headings, paragraphs, emphasis,
   links, lists, blockquotes, and code.
3. Keep unsupported blocks read-only and preserve their exact source text.
4. Serialize only edited blocks and reuse the untouched source for all others.
5. Save through the existing Markdown write path, version snapshots, recovery,
   and index reconciliation.

The first implementation uses a contenteditable surface without a third-party
editor package. If block editing, selection, or paste handling becomes
unreliable, compare ProseMirror and TipTap in a follow-up ADR with license,
bundle, and Android review.

## Consequences

- Markdown compatibility and the existing save path remain intact.
- Unknown syntax can be preserved rather than dropped.
- The editor needs a block parser and serializer with round-trip tests before it
  can be enabled by default.
- Inline entity links remain Markdown URIs and become editable link nodes.
- Rich-text mode must not bypass mention rebuilds, search indexing, or version
  history.

## Acceptance criteria

- A round-trip test preserves unsupported syntax byte-for-byte.
- Editing supported blocks saves valid Markdown and updates search and mentions.
- Entity links survive block edits and open the wiki entry.
- Preview and rich-text mode show the same links and headings.
- A failed parse offers source mode instead of writing a lossy document.

## Implementation staging

1. Block parser and serializer with round-trip tests.
2. Read-only block projection.
3. Editable paragraph, heading, emphasis, and link blocks.
4. Lists, quotes, and code blocks.
5. Toolbar state and keyboard parity with the source editor.
6. Enable by default only after data-loss tests pass.

Stage 1 is implemented: `src/ui/markdownBlocks.ts` parses heading, paragraph, list, quote, code, table, HTML, and blank blocks while preserving each source slice. `e2e/markdown-blocks.spec.ts` proves byte-for-byte round trips, including table and raw HTML blocks kept read-only. Stages 1 and 2 are implemented, plus the stage 3 update primitive: `replaceBlockSource` edits one writable block, preserves its line ending, and refuses table and HTML blocks. Stage 3 adds the editable contenteditable surface for paragraphs and headings, inline emphasis serialization, entity-link clicks, a source-mode switch, Ctrl+S saving of the focused block, and a rich toolbar for bold, italic, strikethrough, inline code, entity links, and clearing formatting, Ctrl+B and Ctrl+I shortcuts, plus editable quotes, list items, and code blocks, with Enter adding list items and Backspace removing empty ones. Tables and raw HTML remain read-only, and source-preservation tests prove edited blocks keep CRLF line endings and escaped Markdown characters and inline code containing backticks, ordered-list start numbers, block-marker escapes, and heading levels four to six, and read-only tables and HTML keep their bytes. The source/rich choice persists per installation; default enablement and broader data-loss hardening remain.
