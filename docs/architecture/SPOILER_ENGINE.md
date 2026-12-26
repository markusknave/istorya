# Spoiler engine

Status: IMPLEMENTED FOR CURRENT SURFACES (PHASE 3). The engine in
`crates/istorya-core/src/reader.rs` drives independent profiles, progression,
nested reveal conditions, manual overrides with audit history, reader view,
reader search and autocomplete, reader exports, AI context, graph filtering,
map filtering, and the spoiler audit report. `crates/istorya-core/tests/spoiler_matrix.rs`
and the reader/map tests cover the leak matrix. Remaining: plugin and cache
paths (plugins are post-MVP and no reader cache exists), restructuring impact
reports, and a complete manual surface audit.
Requirements: R-10.1 through R-10.11, R-6.11, R-6.15, R-22.5, R-25.4.

## Role

The spoiler engine is the confidentiality boundary described in
`docs/security/THREAT_MODEL.md`. One engine governs every read, display,
search, export, AI, plugin, and cache path (R-10.1). Enforcement happens in
the core before data reaches a reader-facing interface. Reader components never
receive restricted rows (R-10.9).

## Visibility states (PARTIAL PHASE 3)

Five states (R-10.2), stored on entities, fields, relationships, and source
references. Schema CHECK constraint (DATA_FORMAT) uses the second column.

| State | Schema value | Meaning |
|---|---|---|
| Public | `public` | Visible to every profile at any progression |
| Progression-locked | `progression_locked` | Visible only after the profile's progression satisfies the reveal conditions |
| Author-only | `author_only` | Never visible to reader profiles; author surfaces only |
| Hidden indefinitely | `hidden` | Invisible until an author action changes it, regardless of progression |
| Custom | `custom` | Governed by an author-defined rule set attached to the subject |

## Inheritance and overrides (IMPLEMENTED PHASE 3)

- An entity's state is the default for its fields; a field with its own state
  overrides the entity value (R-10.2, field overrides).
- Relationships and source references carry their own visibility and are
  evaluated independently of the entities they connect (R-10.4).
- Reveal conditions apply independently at field, relationship, and reference
  granularity (R-10.4).
- Canon branches inherit hierarchically with overrides (R-6.15, PLANNED
  PHASE 2 for branch structure, consumed by the engine in Phase 3).
- The effective state of a subject is resolved top down: canon branch, entity,
  field. The most restrictive applicable decision wins when two rules
  disagree.

## Condition model (IMPLEMENTED PHASE 3)

R-10.3. Reveal conditions compose from leaves and boolean combinators:

```
Condition := Leaf | And(Vec<Condition>) | Or(Vec<Condition>) | Not(Condition)

Leaf :=
    ChapterReached(id)        SceneReached(id)      BookReached(id)
  | EventReached(id)          ManualReveal(id)      CustomMarker(id)
```

Leaves reference stable chapter and scene IDs (R-6.11), never titles or file
names, so retitling and reordering never change meaning. Conditions nest to
arbitrary depth with AND, OR, and NOT.

## Evaluation inputs

Evaluation is a pure function of:

| Input | Source | Notes |
|---|---|---|
| Reader profile | `reader_profiles` row | One of several independent profiles per project (R-10.6) |
| Canon branch | `reader_profiles.canon_branch_id` -> `canon_branches` | Progression is evaluated per branch (R-10.5) |
| Progression | `progression` rows for the profile | Set of revealed chapter IDs with timestamps |
| Scene and chapter IDs | Stable front matter IDs | Structure resolved through the manuscript tree (R-6.11) |
| Subject | Entity, field, relationship, reference, node, marker | Its state and conditions |
| Author overrides | Manual reveal, conceal, temporary override, reset | Author controls with history and revert (R-10.7) |

No wall-clock time, randomness, or environment input participates; the same
inputs always produce the same decision, which makes leak tests deterministic.

## Filtering boundary (IMPLEMENTED FOR CURRENT SURFACES)

Repository functions accept a `Viewer` and return only permitted rows; the UI
never receives restricted rows to hide later (ARCHITECTURE). Every
reader-facing path is in scope (R-10.8): entries, search, suggestions,
autocomplete, history, recents, related items, counts, graphs, markers,
notifications, summaries, AI context, exports, plugins, caches, and background
work.

Author surfaces receive everything, with the preview-as-reader mode
(R-10.7, R-11.3) implemented as an ordinary `Viewer` construction rather than
a separate code path.

## Hidden by default (IMPLEMENTED PHASE 3)

R-10.9: the existence of unrevealed entities is hidden by default.

- A reader-facing list contains only visible subjects. There is no placeholder
  row, no greyed-out name, and no tooltip that reveals existence.
- Counts, summaries, and aggregate statistics are computed over the visible
  set only. A total that includes hidden items is a leak.
- Search, autocomplete, recents, and related items return only visible
  matches, so a hidden name cannot surface through partial input.
- Absence of a subject is indistinguishable from the subject never existing.

## Caching rules (NO READER CACHE YET)

- Reader-facing caches store filtered results only. Unfiltered rows are never
  written to a cache that any reader-facing path can read (R-10.8).
- Cache key: subject content version, profile ID, canon branch ID,
  progression position, and a rules version that changes whenever visibility
  logic changes.
- Invalidation events: progression update, profile or branch change, manual
  reveal or conceal, entity or field edit, canon branch edit, rules version
  bump.
- Background jobs and search indexes hold filtered data or hold data only
  behind the same gate; indexing a hidden subject must never produce a
  reader-visible trace (R-25.4 background-work coverage).
- Phase 1 has no reader-facing caches; nothing in Phase 1 needs re-keying when
  Phase 3 lands.

## Audit (IMPLEMENTED FOR CURRENT SURFACES)

- The Spoiler Audit tool (R-10.10) inspects fields, relationships, references,
  graphs, maps, summaries, AI outputs, and reader exports for exposure.
- Author actions (manual reveal, conceal, temporary override, reset, preview,
  revert) are recorded with actor, time, subject, and previous value
  (R-10.7); the history is reviewable and reversible.
- Audit records are stored with the project and follow the same integrity
  rules as the rest of the database.

## Restructuring and progression impact (IMPLEMENTED PREVIEW)

Chapter and scene IDs are stable and files are named by ID, so moving or
retitling content never rewrites conditions. Reordering still changes meaning:
a chapter moved earlier satisfies `ChapterReached` sooner.
`Project::progression_impact_preview` accepts a proposed chapter order and
returns, per reader profile and subject with a chapter reveal condition, the
affected chapter, move direction, and previous and proposed positions. The
manuscript interface does not yet expose drag reordering; the preview API is
covered by core tests so a future reorder flow can show the report before
committing.

## API shape (PLANNED PHASE 3, Rust)

Illustrative shape for `crates/istorya-core`. Names are design intent and may
shift during implementation; the constraints (single decision point,
repository-level filtering, no UI-side hiding) are not negotiable.

```rust
// PLANNED (PHASE 3). Not present in the Phase 1 tree.

pub enum Visibility { Public, ProgressionLocked, AuthorOnly, Hidden, Custom }

pub enum Condition {
    ChapterReached(DocumentId),
    SceneReached(DocumentId),
    BookReached(DocumentId),
    EventReached(String),
    ManualReveal(String),
    CustomMarker(String),
    And(Vec<Condition>),
    Or(Vec<Condition>),
    Not(Box<Condition>),
}

pub struct Viewer {
    pub profile_id: Uuid,
    pub branch_id: Uuid,
    pub progressed_chapters: BTreeSet<DocumentId>,
    pub author_mode: bool,
}

pub trait SpoilerEngine {
    fn decide(&self, subject: SubjectRef, viewer: &Viewer) -> Visibility;
    fn is_visible(&self, subject: SubjectRef, viewer: &Viewer) -> bool;
    fn filter(&self, subjects: Vec<SubjectRef>, viewer: &Viewer) -> Vec<SubjectRef>;
}

// Repository functions take a Viewer and return permitted rows only:
//   fn visible_entities(conn: &Connection, viewer: &Viewer) -> Result<Vec<Entity>>;
//   fn visible_search_hits(conn: &Connection, query: &str, viewer: &Viewer) -> Result<Vec<Hit>>;
```

Adapters for graphs, maps, notifications, exports, AI context, and the plugin
API wrap the same `SpoilerEngine`; none of them re-implements a decision.

## Test matrix of leak channels (IMPLEMENTED FOR CURRENT SURFACES)

Dedicated spoiler-leak suite (R-10.11, R-25.4). Each row seeds a hidden
subject, exercises the channel, and asserts the subject's name, existence, and
content never appear. A confirmed leak blocks release (R-25.10).

| # | Channel | Surface | Default expectation | Requirement |
|---|---|---|---|---|
| L-01 | Wiki browsing | Reader wiki sidebar and entry pages | Hidden entity absent entirely | R-10.1, R-10.9 |
| L-02 | Search | Full-text and structured search | No hidden match, no count contribution | R-10.8 |
| L-03 | Autocomplete | Prefix queries typing the hidden name | No suggestion exposes the name or its type | R-10.8 |
| L-04 | Counts and summaries | Totals, statistics, related counts | Totals computed over visible set only | R-10.8, R-10.9 |
| L-05 | Recents and history | Recently viewed, history panels | Hidden subjects never listed | R-10.8 |
| L-06 | Related items | Suggestions, backlinks | No hidden neighbour appears | R-10.8 |
| L-07 | Graphs | Relationship graph nodes and edges | Hidden nodes and their edges absent | R-12.4, R-10.8 |
| L-08 | Maps | Marker visibility at a progression point | Hidden markers absent, no ghost positions | R-13.11, R-10.8 |
| L-09 | Notifications | Alerts, reminders, nudges | No notification names a hidden subject | R-10.8 |
| L-10 | Exports | Reader exports and companion guides | Exported bytes contain no hidden content | R-11.5, R-10.8 |
| L-11 | AI context | Context assembly, findings, summaries | Model never sees or emits unrevealed content | R-10.8, R-14.15 |
| L-12 | Plugin API | Any plugin read surface | Plugins receive filtered rows only | R-16.7, R-10.1 |
| L-13 | Caches | Reader-facing caches and indexes | Cache stores filtered data; key includes profile and progression | R-10.8 |
| L-14 | Background work | Jobs, logs, telemetry-free diagnostics | Logs and job results expose nothing reader-visible | R-25.4, R-21.3 |
| L-15 | Structure metadata | File listings, IDs, order, empty states | Existence of hidden subjects not inferable from structure | R-10.9 |
| L-16 | Author preview | Preview-as-reader mode | Behaves exactly like a real reader profile | R-11.3, R-10.7 |

## Current implementation statement

The spoiler engine is implemented for entities, fields, references,
relationships, summaries, maps, graphs, search, exports, AI context, and reader
mode. Manual override actions are recorded in `spoiler_audit`, reader filtering
runs before rows reach reader surfaces, and the audit report covers summaries,
map markers, and features. The spoiler matrix verifies hidden summaries stay out
of reader view, Markdown export, AI context, and the Playwright reader HTML
export. Plugin and cache channels do not exist in the current product.
