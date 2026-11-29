# Changelog

All notable changes to Istorya are recorded here. The format follows Keep a
Changelog. Versions follow semantic versioning once releases begin.

## [Unreleased]

### Added

- Rust core crate with project manifest, Markdown manuscript storage, UUID
  front matter, atomic writes, path containment, and integrity reporting.
- SQLite schema with migrations, pre-migration backups, WAL, foreign keys, and
  schema version refusal for newer projects. Schema version 2 adds the search
  index described below.
- Autosave, recovery journal with restore and discard, and throttled version
  snapshots with history and restore.
- Schema v2 document index with `manuscript_docs`, an FTS5 external-content table,
  and triggers. Version 1 projects migrate with a backup and reindex.
- Incremental index reconciliation on project open, single-document updates on
  save, full reconciliation on document creation, and stale row removal.
- Manuscript search across titles and bodies with prefix terms, case-insensitive
  matching, BM25 ordering, snippets, and a pre-limit result total.
- Binder search mode that opens the selected result.
- Settings store with theme, project folder, autosave interval, low-resource
  flag, reduced motion, and AI consent.
- Central AI consent gate that denies every capability unless explicitly enabled,
  with tests proving zero runtime initialisation when off.
- Tauri 2 shell commands for settings, projects, documents, recovery, versions,
  and chapters and scenes.
- React interface: first-run wizard, project library with open-by-folder,
  three-panel workspace, settings, recovery banner, and version history.
- Playwright end-to-end tests for onboarding, saving, recovery, chapter and scene
  creation, reopening a project, and AI consent.
- Project documentation: requirements index and SRS, architecture and data format
  specifications, five ADRs, roadmap, MVP checklist, post-MVP roadmap, future
  implementation registry, threat model, AI, spoiler, and plugin specifications,
  testing strategy, progress record, guides, release checklist.
- Apache-2.0 license and third-party notice.
- CI workflow for core tests and lint, frontend tests, and desktop shell checks on
  three operating systems.

### Known limits

- Desktop shell is authored but was not linked in the development environment.
- No Android build.
- Wiki, spoiler engine, Reader Mode, AI runtime, maps, graphs, sync, import and
  export, plugins, search outside the manuscript, and rich-text editing are not
  implemented.
- The search index is rebuilt from Markdown when a project opens. External file
  edits are picked up on reopen.

[Unreleased]: https://github.com/istorya/istorya/commits/main
