# ADR 0004: Stable document identifiers

Status: Accepted, 2026-11-29.

## Context

Titles change. Chapters move between books. Reader progression, links between
scenes and wiki entities, version history, and sync conflicts all need to survive
those edits.

## Problem

How are books, chapters, and scenes identified so that renaming and reordering do
not break references?

## Options considered

**Title-based file names and links.** Readable, but renaming breaks links and two
chapters can share a title. Rejected.

**Sequential numbers.** Stable until reordering or importing another project,
then collisions and renumbering appear. Rejected.

**UUIDs in front matter and file names.** Stable, collision-resistant, safe as
path segments, and independent of titles. Chosen.

## Decision

Every document has a UUID v4 generated at creation. It appears in YAML front
matter and in the file or folder name:

```
manuscript/books/<book-id>/book.md
manuscript/books/<book-id>/chapters/<chapter-id>/chapter.md
manuscript/books/<book-id>/chapters/<chapter-id>/scenes/<scene-id>.md
```

On read, the parsed ID must equal the file-system ID. A mismatch is reported as
an integrity issue and the document is skipped rather than silently trusted.
Display order lives in a separate integer field.

## Tradeoffs

Paths are not human-readable, and IDs add noise to diff review. Renaming a title
requires no file operation, which is the point. UUIDv4 is not time-sortable;
project sorting uses file timestamps instead.

## Consequences

Links can use IDs without breaking on rename. Sync can identify the same document
on two devices. Version history and recovery are keyed by ID. Moving a chapter
between books is a future operation that preserves the chapter ID.

## Future implications

Wiki entities should follow the same rule. Import must detect duplicate IDs and
offer a remap instead of overwriting.
