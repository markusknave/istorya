# ADR 0002: Storage separation

Status: Accepted, 2026-11-29.

## Context

Authors need manuscript files they can read and edit outside Istorya, and the
wiki needs structured queries, relationships, and reveal conditions. A single
storage engine for everything would simplify some code and hurt portability.

## Problem

Where does each kind of data live, and what keeps those stores consistent?

## Options considered

**All SQLite.** Strong integrity, transactions, and queries. Manuscript becomes
opaque to other editors and to recovery tools. Rejected.

**All files.** Portable and diff-friendly. Relationships, reveal conditions, and
search across thousands of entries become hand-rolled and slow. Rejected.

**Hybrid: Markdown manuscript, SQLite structured data, asset folders, YAML
manifest.** Each store matches its access pattern. Chosen. Costs: two stores can
drift, so integrity checks and reconciliation are required.

## Decision

- `manuscript/books/<book-id>/book.md`, `chapters/<chapter-id>/chapter.md`, and
  optional `scenes/<scene-id>.md` hold prose with YAML front matter.
- `istorya.db` holds wiki entities, fields, relationships, canon branches,
  progression, version indexes, and project settings.
- `assets/` holds images, maps, and attachments.
- `istorya.yaml` holds project identity, format version, and paths.
- `.istorya/` holds recovery, version snapshots, backups, and logs.

Paths are project-relative by default. Every write is atomic. IDs live in front
matter and file names so titles can change without moving files.

## Tradeoffs

Cross-store transactions are impossible. Saving a document can succeed while its
version row fails. The design accepts a recoverable inconsistency, reports it
through the integrity check, and never claims a save if the file write failed.
Two stores also mean two migration stories.

## Consequences

Manuscript files survive outside the app. Database migration is independent of
manuscript migration. Integrity checks combine both. Future sync must carry both
and reconcile them, which is harder than syncing one store.

## Future implications

If wiki data ever needs to ship as plain files, add an export rather than moving
the source of truth. Keep the manifest format versioned.
