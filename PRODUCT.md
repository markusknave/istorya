# PRODUCT

## What Istorya is

Istorya is a free, offline, open-source desktop application for writing long
fiction and non-fiction. It combines a manuscript editor, a structured
worldbuilding wiki, spoiler-aware reader views, and visual tools for maps and
relationship graphs. One author profile, several workspaces, many projects.

## Who it serves

Novelists, worldbuilders, and series writers who keep notes in scattered files.
They write on an ordinary laptop, sometimes on an Android tablet, and they do not
want their drafts in a cloud account. They care about continuity, spoilers for
their readers, and keeping twenty years of series notes usable.

## Product truths

- Desktop first (Windows, Linux, macOS), Android second (phones and tablets).
- Local-first. No telemetry, no account, no upload without an explicit action.
- Manuscript prose lives in Markdown files a person can open in any editor.
- Structured world data lives in one SQLite database per project.
- AI is optional, local by default, and completely off until the author enables
  it. Off means no model loading, no indexing, no requests.
- Spoiler protection is a security boundary. Reader-facing surfaces never
  receive unrevealed data.
- Apache-2.0. Distributed through GitHub Releases.

## Phase 1 surface

First run: theme, project folder, AI consent, then create or open a project.
Library: projects found under the configured folder, with word counts and
recent activity. Workspace: binder, writing surface, inspector placeholder,
word count, save state, recovery banner. Settings: theme, AI consent, low
resource mode, autosave interval, reduced motion.

Phase 1 is the foundation. Wiki, rich text, spoiler views, maps, sync, import and
export arrive in later phases described in the roadmap. Nothing in the interface
claims a later feature exists.

## Voice

Plain, specific, calm. Labels are verbs where an action happens ("Create
project", "Save now"). Errors say what failed and what to do. No exclamation
marks, no praise, no filler. Reading and writing surfaces stay quiet.

## Visual direction

Renewly-derived: Inter at 400 and 600, grey-blue ramps, 4/8/12/16/24/32/48/64
spacing, 8 px controls and 12 px cards, light shadows only, dark mode by surface
step. No gradients on controls, no decorative borders, no emoji in the product
chrome.
