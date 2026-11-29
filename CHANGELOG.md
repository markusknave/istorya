# Changelog

All notable changes to Istorya are recorded here. The format follows Keep a
Changelog. Versions follow semantic versioning once releases begin.

## [Unreleased]

### Added

- Rust core crate with project manifest, Markdown manuscript storage, UUID
  front matter, atomic writes, path containment, and integrity reporting.
- SQLite schema v1 with migrations, pre-migration backups, WAL, foreign keys, and
  schema version refusal for newer projects.
- Autosave, recovery journal with restore and discard, and throttled version
  snapshots with history and restore.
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
  export, plugins, and rich-text editing are not implemented.

[Unreleased]: https://github.com/istorya/istorya/commits/main
