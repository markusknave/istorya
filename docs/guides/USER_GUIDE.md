# User guide

Status: pre-release 0.1.0. This guide covers the implemented desktop and Android
surfaces. Features that are still deferred are named in the limits table.

## What Istorya is

A free, offline, open-source desktop and Android application for writing long
fiction and non-fiction. It combines a manuscript editor, a structured
worldbuilding wiki, spoiler-aware reader views, maps, relationship graphs, local
AI, and local device synchronization.

Your work stays on your machine. There is no account, no telemetry, and no
upload unless you perform an action that sends something.

## First run

On first launch the onboarding wizard asks for:

1. Theme: light, dark, or match the system.
2. Project directory: the folder where your projects live.
3. AI consent: off by default. See [AI](#ai) below.
4. A first project, or skip and create one from the library.

Each choice is stored locally for this installation. Theme, project directory,
and AI consent are changeable later in Settings.

## Projects

### Create a project

From the library, create a project with a title. Istorya creates a folder inside
the configured project directory containing `istorya.yaml`, a `manuscript/`
tree, an `assets/` folder, and `istorya.db`, the project's own SQLite database.

### Open a project

Enter the folder of an existing project in the library and choose Open project.
A project from a newer application format is refused rather than rewritten.
Portable project packages can be imported from the library and exported from the
workspace. Manuscript imports open an approval-gated structure proposal first:
heading-based chapters and scenes, extracted notes, and front-matter metadata are
shown before anything is added. With local AI enabled, a reader profile selected,
and an extraction model assigned, the proposal can be refined by the local model.

### Library

The library lists projects found under the configured folder with word counts
and recent activity. One projects folder is configured at a time; multiple
workspaces are not exposed yet.

When synchronization leaves both copies of a changed project, the library shows
a conflict banner and hides the incoming conflict copy from the normal list.
Use Review conflict to compare and resolve it.

## Writing

The workspace has a binder, an editor, and an inspector. Chapters and scenes are
separate Markdown files with stable IDs, so retitling a document never renames
its file. Files remain readable in any Markdown editor.

The editor supports Markdown source and a rich-text block mode. Rich mode edits
paragraphs and headings with bold, italic, strikethrough, inline code, quotes,
lists, code blocks, tables, and entity links. Preview renders the result. Focus
mode hides side panels.

The inspector covers document metadata, save state, word and character counts,
reading time, session words, goals, version history, recovery, export, backup,
integrity checks, canon branches, typography, and saved layouts. Exports support
project, book, or chapter scope, plus optional title pages, tables of contents,
chapter numbering, page headers, page footers, and custom front matter for EPUB,
DOCX, and PDF. PDF also offers Letter, A4, A5, and 6 x 9 page sizes plus optional
print bleed. Book export options also provide front matter templates and layout
templates for manuscript, trade 6 x 9, print bleed, and large print A5. The
inspector also tracks asset attribution records with path, title, author, source
URL, license, and notes. Portable project packages and full backups can use a
password for encrypted manual transfer and storage.

## Wiki, maps, graphs, and reader mode

- The wiki has configurable entity types, profile fields, aliases,
  relationships, references, custom fields, canon branches, reveal conditions,
  and mention scanning.
- Maps have markers, layers with opacity, locks, blend modes, and layer groups
  with group show/hide controls,
  backgrounds, features and terrain presets with textures and pressure-aware
  strokes, map templates for blank, regional, city, and dungeon maps, square and
  hex grids, snapshots with comparison and single-layer restore, continuity
  checks, new entities created from markers, and export options for size,
  transparent background, grid, distance bar, legend, layer selection, and PDF
  page layout.
- The relationship graph has author and reader-filtered nodes and edges, several
  layouts, type colors, filters, and wiki navigation.
- Reader mode applies a reader profile and hides unrevealed entities, fields,
  relationships, references, search results, export content, and graph or map
  markers.

## Search

Search covers manuscript text and wiki entries. It matches titles and bodies,
ignores case, treats words as prefixes, and supports quoted phrases plus
`type:`, `title:`, and `body:` operators. Results show the document type, title,
and excerpt. Search is local and does not use AI.

Research notes, maps, and attachments are not in the unified search index yet.

## Autosave, recovery, and versions

- Autosave runs after the configured idle interval, five seconds by default.
  Saves are atomic.
- Recovery checkpoints protect unsaved text while you type. Reopening a project
  offers checkpoints whose content differs from the saved file.
- Automatic version snapshots are throttled. You can inspect and restore earlier
  versions.
- Editing a visible Markdown file outside Istorya is detected through polling,
  window focus, and Reload from disk. Conflicts with the open draft are shown.

## Settings

| Setting | Effect |
|---|---|
| Theme | Light, dark, or system |
| Project directory | Where new projects are created and which folder the library scans |
| AI consent | Enable or disable local AI |
| Low resource mode | Reduces search limits and interface transitions |
| Autosave interval | Delay before an idle save |
| Reduced motion | Less interface animation |
| Device sync | Share projects, pair devices, revoke devices, show the host status |
| Security | AI capability permissions and audit information |

## AI

AI is optional, local by default, and off until you enable it.

- **Off:** every AI capability is denied at the core layer. No model loads, no
  index is built, no request is made.
- **Enabled:** Istorya can connect to local runtimes you installed, such as
  Ollama or LM Studio. It never bundles or downloads model weights.
- Local assistant output is advisory and cannot modify the manuscript. Jobs,
  findings, permissions, context profiles, continuity checks, and saved
  evaluations are available in the workspace.
- External processing needs explicit consent and permission.

## Where your files live

```
<project>/
  istorya.yaml             manifest (title, format version, project ID)
  manuscript/books/...     chapters and scenes as Markdown files
  assets/                  images and other attachments
  istorya.db               project database (wiki, search, canon, settings)
  .istorya/                recovery, versions, backups, sync, conflict data
```

Important `.istorya/` paths:

| Path | Contents |
|---|---|
| `.istorya/recovery/` | Unsaved-text checkpoints; cleared when a save succeeds |
| `.istorya/versions/` | Version snapshots per document |
| `.istorya/backups/` | Automatic database backups before schema migrations |
| `.istorya/sync.json` | Sync peer, remote project id, revisions, last error |
| `.istorya/conflict.json` | Marker on an incoming conflict copy |
| `.istorya/conflict-resolutions/` | Resolution records from conflict review |

Application settings, device tokens, and the sync host CA live in the
application config directory, outside project folders. On Unix the settings and
host secret files are mode `0600`.

## Backup advice

- The simplest reliable backup is a copy of the whole project folder.
- Keep copies on a different disk.
- The workspace offers project backups, a backup schedule with optional
  automatic encryption using a local backup key, full database backups, archive
  retention and restore, and portable packages. Store the revealed backup key
  safely: encrypted automatic backups need it for preview and restore.
- Database backups before migrations are a safety net, not a backup plan.

## Device synchronization

Desktop and Android exchange projects over the local network. All desktop
projects are shared by default.

1. On desktop, open Settings and select Start pairing. The host address field
   shows the Wi-Fi or Ethernet address used in the pairing link; change it if
   Istorya picked a VPN or virtual adapter.
2. On Android, open Settings, scan the QR code, or paste the pairing link.
   Istorya immediately downloads all desktop projects and publishes local
   Android projects to the desktop.
3. Later updates sync automatically at launch, when the app regains focus or
   the network returns, when a project closes, and every five minutes. Use Sync
   now for a manual pass.

The desktop chooses the port at startup; allow it through the host firewall.
After changing the desktop projects folder, restart Istorya so the host rescans
it.

If both copies changed, Istorya keeps the desktop copy as a separate project
named with a conflict timestamp. The library shows a conflict banner. Open
Review conflict, compare the local and desktop text for each chapter or scene,
check the paragraph-level difference list, then choose a side, build a
paragraph merge, or edit the merged result. Saving writes the local project,
records the resolution under `.istorya/conflict-resolutions/`, and can remove
the conflict copy.

## Current limits

| Missing or limited | Status |
|---|---|
| Paragraph comparison and merge builder | Implemented; arbitrary structural merges remain manual |
| Documents added or removed on only one sync side | Not merged by conflict review |
| Camera QR scan on a physical device | Verified on 2026-12-26 |
| Physical Android device validation | Main pairing and sync flow verified; remaining manual checklist open |
| Manual encrypted transfer packages | Post-MVP FI-015 |
| App lock | Implemented; project passwords and encrypted projects deferred (FI-011) |
| Multiple workspaces and workspace switching | Deferred |
| Plugins | Post-MVP |

## Getting help

 Settings includes an app lock that requires a password on startup or after
 locking, stores only an Argon2 password hash in an app-private file, and leaves
 project files unencrypted. Recovery checkpoints and version history stay on
 your machine. Settings includes a local-only diagnostic report with copy and
 manual GitHub issue actions. Nothing is uploaded automatically.
