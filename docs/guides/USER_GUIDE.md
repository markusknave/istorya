# User guide

Status: Phase 1. This guide covers the Phase 1 surface only. Features from
later phases are named with their phase and are not present in the application
today. Requirements: R-4.2 through R-4.5, R-6.1, R-7.1, R-7.8, R-21.1 through
R-21.3, R-14.2 through R-14.4.

## What Istorya is

A free, offline, open-source desktop application for writing long fiction and
non-fiction. Your work stays on your machine: there is no account, no
telemetry, and no upload unless you perform an action that sends something
(R-1.1, R-22.4).

## First run

On first launch the onboarding wizard walks through (R-4.5):

1. Theme: light or dark, changeable later in settings.
2. Project directory: the folder where your projects will live.
3. AI consent: an explicit choice. See [AI consent](#ai-consent) below.
4. Create a new project now, or skip and create one from the library.

Each choice is stored locally on this installation (one user profile per
installation, R-4.1). You can change theme, project directory, and AI consent
later from settings.

## Projects

### Create a project

From the library or onboarding, create a project with a title. The app
creates a folder inside your configured project directory containing
`istorya.yaml` (the manifest), a `manuscript/` tree, an `assets/` folder, and
`istorya.db`, the project's own SQLite database (R-6.5).

### Open a project

Enter the folder of an existing project in the library and choose Open project
(R-4.3). The manifest must declare format version 1; a project from a newer
application version is refused rather than rewritten (R-6.17). Portable project
packages are PLANNED (PHASE 5, R-18.4) and do not exist yet.

### Library

The library lists the projects found under the configured folder with word
counts and recent activity. One projects folder is configurable in Phase 1.
Multiple workspaces and multiple projects per workspace are PLANNED (R-4.2).

## Writing

The workspace is a three-panel layout: binder, editor, and inspector
(R-7.1). In Phase 1 the editor is a plain Markdown text surface with a word
count and a save state indicator. Chapters are separate Markdown files with
stable IDs in the front matter, so retitling a chapter never renames its file
(R-6.7, R-6.11). You can open the same files in any Markdown editor (R-6.9).

The binder creates chapters and scenes and selects the document to edit. The
inspector shows document type, word and character counts, last save time, the
stored path, and version history. Rich-text editing, statuses, layout controls,
statistics, and focus modes are PLANNED (PHASE 2) (R-7.3 through R-7.7, R-6.10).

## Search

The search button in the Manuscript panel switches the binder into search mode.
Type one or more words. Search matches chapter, scene, and book titles and
bodies, ignores case, and treats each word as a prefix, so "sal" finds "salt".
Results show the document type, title, and a text excerpt. Selecting a result
opens that document and returns the binder to its normal tree.

Search covers the manuscript only in this phase. Wiki entries, relationships,
research notes, maps, and attachments are not indexed yet. It is a local,
conventional search. It does not use AI and works when AI consent is off
(R-6.19, R-6.20).

## Autosave and recovery

- **Autosave** runs 5 seconds after you stop typing (R-21.1). Saves are atomic:
  the app writes a temporary file and renames it over the target (ARCHITECTURE).
- **Recovery journal.** While you type, the app checkpoints unsaved text to
  `.istorya` recovery storage after about 1.5 seconds without a keystroke. A
  successful save clears the checkpoint (DATA_FORMAT, R-21.2).
- **After a crash.** Reopening the project shows a recovery banner listing
  documents whose checkpoint differs from the saved file. You choose what to
  restore; nothing is restored silently (R-21.2).
- **Version snapshots.** A save that changes content can store a snapshot under
  `.istorya/versions/`, throttled to one automatic snapshot per document per
  minute. Restoring a version forces a new snapshot. Earlier content can be
  inspected and restored (R-7.8).

## Settings

Available in Phase 1:

| Setting | Effect |
|---|---|
| Theme | Light or dark |
| Project directory | Where new projects are created and which folder the library scans (R-4.4) |
| AI consent | Enable or disable AI; see below (R-14.2, R-14.4) |
| Low resource mode | Stored preference; background work does not exist yet (R-5.3) |
| Autosave interval | Delay before an idle save |
| Reduced motion | Less interface animation (R-20.2) |

## AI consent

AI is optional, local, and off until you turn it on (R-14.2):

- **Declined or unset:** every AI capability is denied at the core service
  layer. No model loads, no index is built, no request of any kind is made
  (R-14.3). Nothing in the interface offers AI features.
- **Enabled:** consent is recorded so later phases can run local models. The
  Phase 1 application itself contains no AI features; enabling it changes
  nothing about your current experience.
- Re-enabling after you disable is always a deliberate action in settings
  (R-14.4).
- AI features are PLANNED (PHASE 3) and will use local runtimes you install
  yourself. Istorya never bundles or downloads model weights (R-14.1).

## Where your files live

Everything is plain files under your project folder:

```
<project>/
  istorya.yaml            manifest (title, format version, project ID)
  manuscript/books/...     chapters and scenes as Markdown files
  assets/                  images and other attachments
  istorya.db               project database (settings, future wiki data)
  .istorya/                hidden folder: recovery, versions, backups, logs
```

Concretely, `.istorya/` (leading dot) holds:

| Path | Contents |
|---|---|
| `.istorya/recovery/` | Unsaved-text checkpoints; cleared when a save succeeds |
| `.istorya/versions/` | Version snapshots per document |
| `.istorya/backups/` | Automatic database backups taken before schema migrations |
| `.istorya/logs/` | Reserved for local diagnostics; nothing is uploaded |

Application-level settings and the AI consent record are stored locally by
the application on this machine (one profile per installation). Manuscript
files remain readable Markdown you can copy or move freely (R-6.9).

## Backup advice

- The simplest reliable backup is a copy of the whole project folder. It
  contains the manuscript, the database, snapshots, and settings.
- Keep copies on a different disk. The app takes database backups before
  migrations automatically; that is a safety net, not a backup plan.
- If you edit Markdown in another editor, let Istorya reopen the project
  afterwards; external-change reconciliation is PLANNED (PHASE 2, R-6.14),
  so in Phase 1 the app assumes files changed only through it.
- Scheduled backups, restore UI, archives, and portable packages are PLANNED
  (PHASE 5, R-18.1 through R-18.4).

## Known Phase 1 limits

Phase 1 is the foundation. The following do not exist yet:

| Missing | Arrives |
|---|---|
| Wiki, entity types, fields, relationships, linking | PLANNED (PHASE 2) |
| Rich-text editor, chapter management tools, statistics | PLANNED (PHASE 2) |
| Unified search across wiki, research, maps, and attachments | PLANNED (PHASE 2) |
| External-change reconciliation | PLANNED (PHASE 2) |
| Reader mode, spoiler protection, canon branches in use | PLANNED (PHASE 3) |
| AI features of any kind | PLANNED (PHASE 3) |
| Relationship maps, graphs, fantasy map editor | PLANNED (PHASE 4) |
| Import, export, book production, sync, backup UI, themes beyond light/dark, Android | PLANNED (PHASE 5) |
| Plugins | POST-MVP (R-16.x) |

The inspector panel is a placeholder in Phase 1. No screen claims a later
feature exists.

## Getting help

Crash diagnostics stay on your machine. Phase 1 writes recovery checkpoints but
does not yet build a copyable diagnostic report (R-21.3). Nothing is uploaded
automatically. When the report screen lands, submitting it will be optional and
manual through a GitHub issue.
