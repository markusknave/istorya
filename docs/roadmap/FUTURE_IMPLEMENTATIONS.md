# Future Implementation Registry

Canonical source: `FUTURE_IMPLEMENTATIONS.yaml`. This file is rendered from that data,
so the two records cannot diverge. Status values follow R-2.3. Nothing here is authorized
for implementation until the project owner approves a post-MVP wave (R-2.7).

Entries: 58. Updated 2026-11-29.

| ID | Name | Phase | Priority | Status |
|---|---|---|---|---|
| FI-001 | Plugin runtime and sandbox | post-MVP wave 4 | high | DEFERRED |
| FI-002 | Plugin SDK for TypeScript and Rust | post-MVP wave 4 | high | DEFERRED |
| FI-003 | Plugin browser and registry | post-MVP wave 4 | medium | DEFERRED |
| FI-004 | Plugin permissions and trust labels | post-MVP wave 4 | high | DEFERRED |
| FI-005 | Plugin updates, rollback, and safe mode | post-MVP wave 4 | medium | DEFERRED |
| FI-006 | Real-time collaborative editing | post-MVP wave 3 | high | DEFERRED |
| FI-007 | Comments and suggested revisions | post-MVP wave 3 | medium | DEFERRED |
| FI-008 | Collaboration roles, invitations, and activity log | post-MVP wave 3 | medium | DEFERRED |
| FI-009 | Self-hosted collaboration server | unassigned | low | PROPOSED |
| FI-010 | iOS application | unassigned | medium | PROPOSED |
| FI-011 | Encrypted projects at rest | post-MVP wave 2 | medium | DEFERRED |
| FI-012 | Application lock with PIN or biometrics | post-MVP wave 2 | medium | DEFERRED |
| FI-013 | Pairing and sync hardening | post-MVP wave 2 | high | DEFERRED |
| FI-014 | Sync conflict review UI | post-MVP wave 2 | high | DEFERRED |
| FI-015 | Encrypted transfer packages | post-MVP wave 2 | medium | DEFERRED |
| FI-016 | Portable project packages | post-MVP wave 1 | medium | DEFERRED |
| FI-017 | Archive and retention controls | post-MVP wave 1 | medium | DEFERRED |
| FI-018 | Scheduled and event-driven backups | post-MVP wave 1 | high | DEFERRED |
| FI-019 | Project repair and recovery workflow | post-MVP wave 1 | high | DEFERRED |
| FI-020 | Scrivener and Word project import | unassigned | medium | PROPOSED |
| FI-021 | Publishing platform adapters | unassigned | low | PROPOSED |
| FI-022 | City, dungeon, interior, and battle maps | post-MVP wave 2 | medium | DEFERRED |
| FI-023 | Raster to vector map conversion | unassigned | medium | PROPOSED |
| FI-024 | Map layer import and export | post-MVP wave 3 | low | DEFERRED |
| FI-025 | Map print layouts and legends | post-MVP wave 3 | low | DEFERRED |
| FI-026 | Graph layout and styling expansion | post-MVP wave 2 | medium | DEFERRED |
| FI-027 | Graph templates and saved views | post-MVP wave 2 | low | DEFERRED |
| FI-028 | Wiki field validation engine | post-MVP wave 1 | medium | DEFERRED |
| FI-029 | Wiki entity and relationship history | post-MVP wave 1 | medium | DEFERRED |
| FI-030 | Non-fiction citations and footnotes | unassigned | medium | PROPOSED |
| FI-031 | Character arc tracking | unassigned | low | PROPOSED |
| FI-032 | Spoiler condition builder UI | post-MVP wave 1 | medium | DEFERRED |
| FI-033 | Progression impact reports | post-MVP wave 1 | high | DEFERRED |
| FI-034 | Reader AI with spoiler-scoped context | unassigned | low | PROPOSED |
| FI-035 | Spoiler audit report export | post-MVP wave 1 | low | DEFERRED |
| FI-036 | External AI provider support | unassigned | low | PROPOSED |
| FI-037 | AI translation of project content | unassigned | low | PROPOSED |
| FI-038 | AI plugin workflows | post-MVP wave 4 | medium | DEFERRED |
| FI-039 | Advanced semantic search | post-MVP wave 3 | medium | DEFERRED |
| FI-040 | AI evaluation harness | post-MVP wave 3 | medium | DEFERRED |
| FI-041 | High contrast and color-blind themes | post-MVP wave 1 | medium | DEFERRED |
| FI-042 | Screen-reader certification | post-MVP wave 3 | medium | DEFERRED |
| FI-043 | Shortcut profiles and visual editor | post-MVP wave 1 | medium | DEFERRED |
| FI-044 | Localization and right-to-left support | unassigned | medium | PROPOSED |
| FI-045 | Dyslexia-friendly typography options | unassigned | low | PROPOSED |
| FI-046 | Incremental index and cache management | post-MVP wave 1 | high | PARTIALLY_IMPLEMENTED |
| FI-047 | Large-project virtualization | post-MVP wave 2 | medium | DEFERRED |
| FI-048 | Android tablet stylus and pressure support | post-MVP wave 2 | medium | DEFERRED |
| FI-049 | Quick capture for Android | unassigned | low | PROPOSED |
| FI-050 | Manuscript branching and alternates | post-MVP wave 2 | medium | DEFERRED |
| FI-051 | Project statistics and goal history | post-MVP wave 2 | low | DEFERRED |
| FI-052 | Revision mode and snapshot comparison | post-MVP wave 2 | medium | DEFERRED |
| FI-053 | Fuzzing and property tests for storage | unassigned | medium | PROPOSED |
| FI-054 | Android CI and device test matrix | post-MVP wave 2 | high | DEFERRED |
| FI-055 | Release signing and updater channels | post-MVP wave 3 | medium | DEFERRED |
| FI-056 | Performance budgets without telemetry | unassigned | low | PROPOSED |
| FI-057 | Collaboration conflict retention | post-MVP wave 3 | medium | DEFERRED |
| FI-058 | Reader Mode personal annotations | post-MVP wave 2 | low | DEFERRED |

## FI-001 Plugin runtime and sandbox

Status: DEFERRED · Phase: post-MVP wave 4 · Priority: high · Category: Plugins

Sandboxed host for third-party Rust (WASM) and TypeScript plugins.

Purpose: Let authors extend editor, wiki, maps, import and export, and AI workflows without expanding core for every idea.

Value: Keeps the core small while the community adds specialised tools.

Expected functionality:
- Load WASM modules and a restricted JS context.
- Expose versioned host API handles.
- Enforce CPU, memory, and wall-clock limits.
- Terminate unresponsive plugins and report the failure.

Related modules: plugin-host, tauri-ipc

Dependencies: FI-002, capability manifest format

Technical considerations: WASM component model with a WASI subset; JS in a worker without DOM or Node access. Two runtimes double the test surface.

Security and privacy: Plugins cannot read project files, SQLite, or AI state without granted permissions. No network by default. Every call is audited.

Platform considerations: Desktop first; Android depends on WASM performance on tablets.

Acceptance criteria:
- A plugin with no permissions runs a command and returns a result.
- A plugin exceeding its budget is stopped and the host stays responsive.
- Safe mode starts with every plugin disabled.

Related requirements: R-16.1, R-16.2, R-16.7

Notes on partial implementation: No plugin code exists. The boundary design is recorded in docs/architecture/PLUGIN_SDK.md.

## FI-002 Plugin SDK for TypeScript and Rust

Status: DEFERRED · Phase: post-MVP wave 4 · Priority: high · Category: Plugins

Published SDK crates and npm packages with typed bindings.

Purpose: Give plugin authors a stable contract and local tooling instead of reverse-engineering IPC.

Value: Reduces breakage and review cost for community plugins.

Expected functionality:
- Typed APIs for panels, editor, wiki types and fields, graph and map layers, import and export, AI tasks, commands, and settings.
- Templates, examples, local test harness, and a manifest validator.

Related modules: sdk, plugin-host

Dependencies: FI-001, public API versioning policy

Technical considerations: Generate types from Rust definitions; semver with deprecation windows; compile-time and runtime capability checks.

Security and privacy: The SDK cannot widen permissions. Examples avoid network calls. Manifests carry no secrets.

Platform considerations: Node and Rust toolchains on desktop; WASM packaging for Android.

Acceptance criteria:
- A template plugin builds and loads with only documented dependencies.
- API breakage is caught by a compatibility test across two minor versions.

Related requirements: R-16.6

Notes on partial implementation: Documentation exists as a planned surface only.

## FI-003 Plugin browser and registry

Status: DEFERRED · Phase: post-MVP wave 4 · Priority: medium · Category: Plugins

In-app discovery for official, community, and locally imported plugins.

Purpose: Make installation understandable without leaving the app.

Value: Trust and compatibility are visible before activation.

Expected functionality:
- Listings show developer, version, supported Istorya versions, platforms, permissions, dependencies, license, changelog, repository, and integrity hash.
- Local install from a file.

Related modules: plugin-browser

Dependencies: FI-001, FI-002, release signing

Technical considerations: A static index is fetched only on explicit action and cached with an expiry. Offline browsing covers installed plugins.

Security and privacy: No silent installs. Index metadata is untrusted input and validated. No telemetry from browsing.

Platform considerations: Desktop primary; Android layout required for parity.

Acceptance criteria:
- An incompatible listing cannot be installed.
- Installed plugins remain visible and removable while offline.

Related requirements: R-16.1, R-16.4

Notes on partial implementation: Not started.

## FI-004 Plugin permissions and trust labels

Status: DEFERRED · Phase: post-MVP wave 4 · Priority: high · Category: Plugins

Granular, project-scoped read and write permissions with trust classification.

Purpose: Keep plugin access explicit and revocable.

Value: Limits damage from a compromised or careless plugin.

Expected functionality:
- Permission classes required, optional, and conditional.
- Per-project grants with inspect, restrict, and revoke.
- Trust labels official, community-reviewed, unreviewed, and local.

Related modules: plugin-host, settings

Dependencies: FI-001

Technical considerations: Checks live in the host bridge, not in plugin code. Grants are stored per project and workspace. Revocation applies to the next call.

Security and privacy: Plugins inherit spoiler and AI consent rules. No raw SQLite access. Labels are not safety guarantees and the interface says so.

Platform considerations: Same model on desktop and Android.

Acceptance criteria:
- Revoking a permission blocks the next call without restart.
- A plugin with AI permission gets no AI access while consent is off.

Related requirements: R-16.3, R-16.7

Notes on partial implementation: Design only.

## FI-005 Plugin updates, rollback, and safe mode

Status: DEFERRED · Phase: post-MVP wave 4 · Priority: medium · Category: Plugins

User-controlled updates with compatibility checks and recovery.

Purpose: Avoid breaking a working project when a plugin changes.

Value: Protects project data and lets authors back out.

Expected functionality:
- Update notice and explicit confirmation.
- Dependency and version checks, backup before data-changing updates.
- Rollback, per-plugin disable, error log, and safe mode.

Related modules: plugin-host, backup

Dependencies: FI-001, FI-004, backup subsystem

Technical considerations: Content-addressed plugin versions with atomic activation. Rollback keeps the previous package and configuration.

Security and privacy: Backup before data-changing updates. No silent updates. Network access only on user action.

Platform considerations: Desktop and Android.

Acceptance criteria:
- An update can be rolled back with its configuration.
- Safe mode launches with all plugins disabled and names the failure.

Related requirements: R-16.5

Notes on partial implementation: Not started.

## FI-006 Real-time collaborative editing

Status: DEFERRED · Phase: post-MVP wave 3 · Priority: high · Category: Collaboration

Simultaneous editing of a story by multiple contributors.

Purpose: Support co-writing and editing without cloud hosting.

Value: Opens Istorya to writing partners and editors while staying local-first.

Expected functionality:
- Presence and cursor sharing.
- Per-document sessions over LAN or peer-to-peer.
- Offline divergence with merge on reconnect.
- Undo scoped to the author.

Related modules: sync, editor

Dependencies: FI-010, conflict model, FI-009

Technical considerations: CRDT or operation log with stable document IDs. Snapshots act as checkpoints. The CRDT choice carries migration and memory cost.

Security and privacy: End-to-end encryption for sessions. Identity keys stored locally. No third-party relay.

Platform considerations: Desktop hosts; Android participates. Both need responsive editing.

Acceptance criteria:
- Two clients edit the same chapter offline and converge without lost text.
- An editor cannot see unrevealed wiki data through collaboration messages.

Related requirements: R-19.1

Notes on partial implementation: Document operation metadata is not in schema v1.

## FI-007 Comments and suggested revisions

Status: DEFERRED · Phase: post-MVP wave 3 · Priority: medium · Category: Collaboration

Anchored comments and proposed edits the author accepts or rejects.

Purpose: Separate feedback from the manuscript text.

Value: Gives editors a low-friction review loop.

Expected functionality:
- Paragraph and range anchors with threads and resolve.
- Suggested insertions and deletions with accept and reject.
- Spoiler-aware visibility.

Related modules: editor, wiki

Dependencies: FI-006, stable anchors

Technical considerations: Anchors use document IDs plus quote and position hints. Surviving edits requires re-anchoring.

Security and privacy: Comments can carry spoilers and follow the spoiler engine. Reviewer roles limit access.

Platform considerations: Desktop and Android.

Acceptance criteria:
- A suggestion on shifted text re-anchors or asks the author.
- A reader profile never sees author-only comments.

Related requirements: R-19.1

Notes on partial implementation: Not started.

## FI-008 Collaboration roles, invitations, and activity log

Status: DEFERRED · Phase: post-MVP wave 3 · Priority: medium · Category: Collaboration

Local contributor identities, an invitation flow, and reviewable activity.

Purpose: Make multi-author work accountable without accounts on a server.

Value: Trust for shared projects.

Expected functionality:
- Roles owner, editor, commenter, and reader.
- Invitation tokens and per-project access.
- Activity entries for edits, restores, permission changes, and exports.

Related modules: sync, settings

Dependencies: FI-006, FI-009

Technical considerations: Signed invitations bound to device keys. The activity log is append-only and exportable.

Security and privacy: Least privilege by default. Revocation invalidates sessions and tokens. No central identity provider.

Platform considerations: Desktop hosts invitations; Android accepts.

Acceptance criteria:
- A revoked editor loses access on the next request.
- The log shows who changed what and when.

Related requirements: R-19.1

Notes on partial implementation: Not started.

## FI-009 Self-hosted collaboration server

Status: PROPOSED · Phase: unassigned · Priority: low · Category: Collaboration

Optional user-operated server for collaboration beyond one LAN.

Purpose: Allow remote co-writing for authors who run their own infrastructure.

Value: Remote collaboration without paid hosting.

Expected functionality:
- Small server binary or container.
- Project sync, identity, conflict handling, and admin documentation.

Related modules: sync

Dependencies: FI-006, FI-008, FI-014

Technical considerations: Reuse the sync protocol. The server stores encrypted blobs or plaintext depending on the deployment, documented plainly.

Security and privacy: No telemetry. Operator controls access. TLS in transport, optional at-rest encryption.

Platform considerations: Linux server first; Windows and macOS optional.

Acceptance criteria:
- A project synchronises through a self-hosted instance with the desktop offline.
- Backup and upgrade procedures are documented and tested.

Related requirements: R-19.2

Notes on partial implementation: Proposal only; not authorized.

## FI-010 iOS application

Status: PROPOSED · Phase: unassigned · Priority: medium · Category: Platform

iPhone and iPad build sharing core models and the project format.

Purpose: Serve authors who use Apple mobile devices.

Value: Broadens reach without changing the data model.

Expected functionality:
- Shell over the Rust core.
- Files access, sync client, Reader Mode, and a responsive mobile interface.

Related modules: all

Dependencies: Android parity work, FI-013

Technical considerations: Tauri iOS support must be validated. A native shell over the core is the fallback. App Store distribution conflicts with free distribution rules and needs an owner decision.

Security and privacy: No analytics. Local storage. Same encryption rules.

Platform considerations: iOS 17 and newer.

Acceptance criteria:
- A desktop project opens on iOS with identical Markdown and wiki data.
- Reader Mode respects progression on iOS.

Related requirements: R-4.1, R-29.2

Notes on partial implementation: Only architectural anticipation exists. App Store policy is an open decision.

## FI-011 Encrypted projects at rest

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: medium · Category: Data security

Optional encryption of project files and database.

Purpose: Protect drafts on shared or lost devices.

Value: Privacy for sensitive work.

Expected functionality:
- Project passphrase and unlock at open.
- Encrypted Markdown and database.
- Lock on idle and a recovery key with clear warnings.

Related modules: project, storage

Dependencies: FI-012, key management

Technical considerations: Per-project key derived with Argon2id. Encrypt file bodies and SQLite pages or use an encrypted container. Markdown readability is lost while locked; document that tradeoff.

Security and privacy: The threat model must cover memory, swap, crash dumps, and recovery checkpoints. No key escrow.

Platform considerations: Desktop and Android, using OS keystores where available.

Acceptance criteria:
- A locked project cannot be read from disk without the passphrase.
- Loss of the passphrase is warned about and recovery is impossible by design.

Related requirements: R-17.3, R-18.4

Notes on partial implementation: No encryption exists. The plaintext recovery journal must be covered when encryption lands.

## FI-012 Application lock with PIN or biometrics

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: medium · Category: Data security

Local lock screen for the application or one project.

Purpose: Stop casual access on a shared machine.

Value: Basic privacy with little friction.

Expected functionality:
- PIN and OS biometrics where available.
- Idle timeout, failed-attempt delay, panic lock, and project-specific lock.

Related modules: settings, security

Dependencies: FI-011

Technical considerations: Use the OS keychain or Android Keystore. Never store the PIN reversibly. Rate-limit attempts.

Security and privacy: Does not replace disk encryption. Recovery is documented.

Platform considerations: Windows Hello, macOS Touch ID, Linux PIN or polkit, Android biometrics.

Acceptance criteria:
- The app locks after the configured idle time.
- Failed attempts delay rather than erase data.

Related requirements: R-17.3

Notes on partial implementation: Not started.

## FI-013 Pairing and sync hardening

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: high · Category: Sync

Additional pairing options and sync resilience beyond the MVP QR flow.

Purpose: Make local sync dependable on real networks.

Value: Fewer support problems in homes with changing addresses.

Expected functionality:
- mDNS discovery and re-pair after network change.
- Pinned device certificates and rotation.
- Bandwidth limits, pause, detailed log, and diagnostics export.

Related modules: sync

Dependencies: MVP sync, FI-011

Technical considerations: Discovery is optional; QR remains the trust anchor. Certificate pinning with an explicit rotation flow.

Security and privacy: No plaintext discovery metadata containing project names. Logs redact content.

Platform considerations: Desktop host; Android client.

Acceptance criteria:
- Sync recovers after a router restart without re-pairing.
- A changed device certificate must be re-approved.

Related requirements: R-17.1, R-17.2

Notes on partial implementation: The MVP QR pairing, TLS host, paired-device store, and bundle sync are implemented. Discovery, certificate rotation, pause, limits, and diagnostics are not built.

## FI-014 Sync conflict review UI

Status: PARTIALLY_IMPLEMENTED · Phase: post-MVP wave 2 · Priority: high · Category: Sync

Paragraph-level comparison and manual merge when both devices edited the same scene.

Purpose: Never overwrite a writing session silently.

Value: Protects the author's work.

Expected functionality:
- Side-by-side and inline views.
- Choose either paragraph or merge both.
- Save a resolution record and allow reopening.

Related modules: sync, editor

Dependencies: conflict model

Technical considerations: Diff at paragraph and word level. Store both versions as immutable snapshots before merge.

Security and privacy: Conflict content stays local. Export of a conflict is explicit.

Platform considerations: Desktop and Android.

Acceptance criteria:
- Both versions remain recoverable until resolution.
- The resolution appears in version history with a note.

Related requirements: R-17.4

Notes on partial implementation: Marked conflict copies appear in the library. The review screen compares chapter and scene text side by side, supports local, desktop, or manual merged text, records each resolution under `.istorya/conflict-resolutions/`, and can remove the copy. Paragraph-level diff, inline markers, and version-history entries are not built.

## FI-015 Encrypted transfer packages

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: medium · Category: Sync

Project packages for USB or other manual transfer with encryption.

Purpose: Move a project between machines without a network.

Value: Works offline and in restricted environments.

Expected functionality:
- Create a package with a passphrase.
- Import with integrity verification.
- Support a selected chapter set or a full project with a contents manifest.

Related modules: backup, sync

Dependencies: FI-011, FI-017

Technical considerations: Archive with authenticated encryption. Stream large projects. Make import resumable.

Security and privacy: Passphrases are never stored. Integrity is verified before extraction. Reject path traversal.

Platform considerations: Any platform with file access.

Acceptance criteria:
- A tampered package is rejected before extraction.
- Import creates a new project and never touches an existing one.

Related requirements: R-17.5, R-18.4

Notes on partial implementation: Not started.

## FI-016 Portable project packages

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: medium · Category: Data

Single-file project export and import for sharing and archiving.

Purpose: Move a complete project as one artifact.

Value: Simpler backups and handoff.

Expected functionality:
- Package manuscript, database, maps, assets, and metadata.
- Import as a new project with a checksum and version manifest.

Related modules: backup, project

Dependencies: FI-015

Technical considerations: ZIP container with a manifest and streaming copy. Avoid loading assets into memory.

Security and privacy: Reject absolute or parent paths inside archives. Verify checksums. Never overwrite an existing project.

Platform considerations: All platforms.

Acceptance criteria:
- A package round-trips a project onto another machine.
- A malicious archive cannot write outside the import folder.

Related requirements: R-18.4

Notes on partial implementation: Project folders are self-contained, but no package format exists.

## FI-017 Archive and retention controls

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: medium · Category: Data

Recoverable archive for deleted stories, chapters, wiki entries, and maps.

Purpose: Undo mistakes after the fact.

Value: Prevents permanent loss from a misclick.

Expected functionality:
- Move to archive instead of deleting.
- Configurable retention, default 60 days.
- Restore, delete now, archive browser, and size reporting.

Related modules: project, wiki, maps

Dependencies: trash model

Technical considerations: Archive table plus moved files. Background cleanup follows the user policy.

Security and privacy: Deletion requires confirmation. Expired items purge on schedule. No silent purge.

Platform considerations: All platforms.

Acceptance criteria:
- A deleted chapter is restored within retention.
- Expired items purge only after the configured period.

Related requirements: R-18.3

Notes on partial implementation: Not started.

## FI-018 Scheduled and event-driven backups

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: high · Category: Data

Configurable automatic backups before risky operations and on a schedule.

Purpose: Give authors a safety net without manual copies.

Value: Core reliability promise.

Expected functionality:
- Backup before import, export, sync, migration, and bulk edits.
- Interval backups with retention.
- Restore a file, chapter, book, or the whole project.
- Compare before restoring.

Related modules: backup

Dependencies: project storage

Technical considerations: Incremental content-addressed backups with a manifest. Verify restore in tests.

Security and privacy: Encrypted when project encryption is on. No upload. Disk-space limits are surfaced.

Platform considerations: All platforms, Android included.

Acceptance criteria:
- A backup exists before every migration and import.
- Restoring a chapter and a whole project both work in tests.

Related requirements: R-18.1, R-18.2

Notes on partial implementation: Only a pre-migration database copy exists in Phase 1. Manuscript backups, scheduling, and restore UI are absent.

## FI-019 Project repair and recovery workflow

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: high · Category: Data

Guided repair for damaged manifests, databases, and manuscript folders.

Purpose: Help authors recover without editing files by hand.

Value: Turns corruption from a support incident into a recoverable state.

Expected functionality:
- Diagnose and explain the problem.
- Offer reversible repairs with a preview.
- Require confirmation for destructive steps.
- Log repairs and reopen the project.

Related modules: integrity

Dependencies: backup

Technical considerations: Repairs are limited to reversible operations: rebuild the index, reattach orphaned scenes, recreate missing front matter from the file name, rerun migrations from a backup.

Security and privacy: Never delete prose. Every repair writes a backup first. Repairs are auditable.

Platform considerations: All platforms.

Acceptance criteria:
- A project with a broken front matter block opens after guided repair.
- No repair deletes manuscript content without explicit confirmation.

Related requirements: R-6.13

Notes on partial implementation: Integrity checks and a pre-migration backup exist. Repair actions do not.

## FI-020 Scrivener and Word project import

Status: PROPOSED · Phase: unassigned · Priority: medium · Category: Import

Import Scrivener projects and structured DOCX outlines with hierarchy.

Purpose: Meet authors where their existing manuscripts live.

Value: Reduces switching cost.

Expected functionality:
- Map binder hierarchy to books, chapters, and scenes.
- Preserve notes and report unmapped items.
- Never overwrite an existing project.

Related modules: import

Dependencies: DOCX import, binder

Technical considerations: The Scrivener package format is undocumented and versioned. Build mapping tests from real fixtures.

Security and privacy: Imported text is untrusted. Sanitize markup and paths. Never execute macros.

Platform considerations: Desktop.

Acceptance criteria:
- A Scrivener project imports with chapter order preserved.
- Unsupported items are listed, not dropped silently.

Related requirements: R-15.1, R-15.2

Notes on partial implementation: Proposal.

## FI-021 Publishing platform adapters

Status: PROPOSED · Phase: unassigned · Priority: low · Category: Export

Optional export adapters for retail and print platforms.

Purpose: Reduce manual formatting for self-publishing.

Value: Convenience only, never a required paid service.

Expected functionality:
- Plugin-based adapters for EPUB retailers, print-on-demand services, and metadata presets.

Related modules: export, plugins

Dependencies: FI-001, EPUB export

Technical considerations: Adapters are plugins. No network without explicit action. Credentials live in the OS keychain.

Security and privacy: No bundled commercial API keys. No upload without confirmation.

Platform considerations: Desktop.

Acceptance criteria:
- An adapter is optional and removable.
- No credentials are logged.

Related requirements: R-16.1, R-1.4

Notes on partial implementation: Proposal; depends on the plugin platform.

## FI-022 City, dungeon, interior, and battle maps

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: medium · Category: Maps

Additional map scopes beyond world, continent, country, and region.

Purpose: Support scene-level geography.

Value: One tool for macro and micro geography.

Expected functionality:
- Separate canvas types and scale presets.
- Grid presets, token placement, reveal layers, and export sizes.

Related modules: maps

Dependencies: map editor

Technical considerations: Reuse the vector layer engine. Add grid and measurement profiles. Large battle maps need tiling.

Security and privacy: Progression-aware markers. No hidden labels in reader exports.

Platform considerations: Desktop and Android tablets with stylus.

Acceptance criteria:
- A battle map can use a 5 ft grid and export at print size.
- A city map links to its region map as a child.

Related requirements: R-13.1

Notes on partial implementation: The four MVP scopes are required; these are additional.

## FI-023 Raster to vector map conversion

Status: PROPOSED · Phase: unassigned · Priority: medium · Category: Maps

Assisted tracing of imported map images into editable layers.

Purpose: Let authors reuse hand-drawn or generated maps.

Value: Saves redrawing when the result is honest.

Expected functionality:
- Edge detection for coastlines, rivers, and roads.
- Confidence report and manual trace fallback.
- Never claim perfect conversion.

Related modules: maps, ai

Dependencies: map editor

Technical considerations: Local edge detection needs no AI model. Semantic labelling needs a model and consent.

Security and privacy: Local processing only. Imported images remain in assets. No external service by default.

Platform considerations: Desktop recommended; tablet for tracing.

Acceptance criteria:
- Converted layers are marked approximate.
- Manual tracing is available for every import.

Related requirements: R-13.3

Notes on partial implementation: Optional in the MVP wording. No code.

## FI-024 Map layer import and export

Status: DEFERRED · Phase: post-MVP wave 3 · Priority: low · Category: Maps

Move layers between maps and share reusable layer files.

Purpose: Reuse terrain and decoration work.

Value: Consistency across a series.

Expected functionality:
- Export selected layers with assets and metadata.
- Import with a placement preview.

Related modules: maps

Dependencies: map editor

Technical considerations: Versioned layer package. Deduplicate assets.

Security and privacy: Imported assets carry license metadata. Warn on unknown licenses.

Platform considerations: Desktop and Android.

Acceptance criteria:
- A layer round-trips with textures and labels.
- License fields survive import.

Related requirements: R-13.5

Notes on partial implementation: Not started.

## FI-025 Map print layouts and legends

Status: DEFERRED · Phase: post-MVP wave 3 · Priority: low · Category: Maps

Print-oriented map sheets with title, legend, scale, and margins.

Purpose: Turn a working map into a handout.

Value: Useful for tabletop and companion books.

Expected functionality:
- Page sizes, bleed, crop marks, legend editor, scale bar, north arrow, title block, and export presets.

Related modules: maps, export

Dependencies: map export

Technical considerations: Vector output preferred. Raster textures at print DPI.

Security and privacy: No hidden markers in reader-facing print output.

Platform considerations: Desktop.

Acceptance criteria:
- A print PDF includes a legend and scale bar.
- Bleed and crop marks match the preset.

Related requirements: R-13.9

Notes on partial implementation: Basic export is MVP; print layouts are extra.

## FI-026 Graph layout and styling expansion

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: medium · Category: Visualization

Additional layouts, filters, and styling beyond MVP graphs.

Purpose: Make large relationship graphs readable.

Value: Scales from a dozen characters to a series bible.

Expected functionality:
- Force-directed tuning, layered, radial, and timeline hybrids.
- Filters by relationship type and saved views.
- Custom node shapes and icon sets.

Related modules: graphs

Dependencies: graph engine, wiki

Technical considerations: Layout performance at 1000 or more nodes. Canvas or WebGL fallback.

Security and privacy: View data obeys spoiler and canon filters before rendering.

Platform considerations: Desktop and Android tablets.

Acceptance criteria:
- A 1000-node graph pans without freezing.
- Saved views restore filters and positions.

Related requirements: R-12.1, R-12.2

Notes on partial implementation: MVP graphs are basic by design.

## FI-027 Graph templates and saved views

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: low · Category: Visualization

Reusable graph configurations for families, factions, and timelines.

Purpose: Avoid rebuilding the same chart for every project.

Value: Consistency and speed.

Expected functionality:
- Templates for family tree, faction map, timeline, and dependency map.
- Save and duplicate views. Share as plugin assets.

Related modules: graphs

Dependencies: FI-026

Technical considerations: Templates store layout, filters, and style, never entity data.

Security and privacy: Templates cannot widen spoiler visibility.

Platform considerations: Desktop and Android.

Acceptance criteria:
- A template applied to a project shows only that project's entities.
- A shared template contains no project content.

Related requirements: R-12.2

Notes on partial implementation: Proposal.

## FI-028 Wiki field validation engine

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: medium · Category: Wiki

Declarative validation for custom fields and templates.

Purpose: Keep structured world data consistent.

Value: Fewer broken references and inconsistent dates.

Expected functionality:
- Rules for required, range, pattern, uniqueness, reference existence, and cross-field constraints.
- Validation report and inheritance through templates.

Related modules: wiki

Dependencies: custom fields

Technical considerations: Schema JSON with a versioned rule language. Evaluate on save and in a bulk audit.

Security and privacy: Rules cannot execute scripts. Imported templates are validated before use.

Platform considerations: All platforms.

Acceptance criteria:
- An invalid date or broken reference is reported before save.
- A template rule applies to inherited fields.

Related requirements: R-8.2

Notes on partial implementation: Field storage exists in schema v1; validation does not.

## FI-029 Wiki entity and relationship history

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: medium · Category: Wiki

Version history for wiki entries and relationships.

Purpose: Undo worldbuilding mistakes and compare canon changes.

Value: Confidence in long projects.

Expected functionality:
- Per-field diffs with restore.
- Relationship history with canon-branch awareness.

Related modules: wiki, versions

Dependencies: version store

Technical considerations: Store deltas or snapshots. Field-level history is more complex than document snapshots.

Security and privacy: Historical reveal conditions are audited. Reader views never see author history.

Platform considerations: All platforms.

Acceptance criteria:
- A field edit can be compared and restored.
- History never exposes author-only data to a reader.

Related requirements: R-9.2

Notes on partial implementation: Document versioning exists; wiki history does not.

## FI-030 Non-fiction citations and footnotes

Status: PROPOSED · Phase: unassigned · Priority: medium · Category: Writing

Citation manager, footnotes, endnotes, and bibliography export.

Purpose: Support essays, history, and research-heavy non-fiction.

Value: Broadens the product beyond fiction.

Expected functionality:
- Citation fields and footnote insertion.
- Bibliography styles and export to DOCX and PDF.
- References linked to research notes.

Related modules: editor, export, wiki

Dependencies: rich-text editor, export

Technical considerations: A citation format engine. CSL support is large but standard.

Security and privacy: Sources may be private. No external lookup without consent.

Platform considerations: All platforms.

Acceptance criteria:
- Footnotes survive DOCX and PDF export.
- A bibliography can cover selected chapters.

Related requirements: R-1.5

Notes on partial implementation: Non-fiction is in scope but citations are not specified for MVP.

## FI-031 Character arc tracking

Status: PROPOSED · Phase: unassigned · Priority: low · Category: Wiki

Track goals, conflicts, and change across chapters per character.

Purpose: See arcs across a long manuscript.

Value: Helps structural revision.

Expected functionality:
- Arc beats linked to chapters.
- Progress view and missing-beat warnings.

Related modules: wiki, graphs

Dependencies: wiki relationships, manuscript index

Technical considerations: Link beats to stable chapter IDs and recalculate on restructuring.

Security and privacy: Arc notes can be author-only.

Platform considerations: Desktop primary.

Acceptance criteria:
- An arc view lists beats in chapter order.
- A missing beat is reported without modifying prose.

Related requirements: R-8.4

Notes on partial implementation: Proposal.

## FI-032 Spoiler condition builder UI

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: medium · Category: Spoiler

Visual editor for nested reveal conditions.

Purpose: Make AND, OR, and NOT rules understandable.

Value: Authors avoid accidental leaks.

Expected functionality:
- Expression tree editing with validation.
- Preview against a reader profile.
- Plain-language summary.

Related modules: spoiler

Dependencies: spoiler engine

Technical considerations: The UI produces the same AST the engine evaluates. No parallel rule format.

Security and privacy: Preview uses the real engine, not a simplified mock.

Platform considerations: All platforms.

Acceptance criteria:
- A saved nested condition evaluates identically in search and reader views.
- An invalid expression cannot be saved.

Related requirements: R-10.3

Notes on partial implementation: The condition model is specified in docs/architecture/SPOILER_ENGINE.md; no code.

## FI-033 Progression impact reports

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: high · Category: Spoiler

Report which profiles lose or gain reveals after manuscript restructuring.

Purpose: Prevent accidental spoilers or early reveals when chapters move.

Value: Protects the reader experience through revisions.

Expected functionality:
- Compare progression before and after reorder.
- List affected profiles and entities.
- Suggest manual reveal adjustments.

Related modules: spoiler, manuscript

Dependencies: stable IDs, reader profiles

Technical considerations: Depends on stable chapter IDs and recorded progression. Requires a diff of reveal outcomes.

Security and privacy: The report is author-only.

Platform considerations: All platforms.

Acceptance criteria:
- Reordering chapters produces a report naming affected profiles.
- Applying an adjustment is auditable and revertible.

Related requirements: R-10.5

Notes on partial implementation: Not started.

## FI-034 Reader AI with spoiler-scoped context

Status: PROPOSED · Phase: unassigned · Priority: low · Category: AI

Assistant in Reader Mode limited to revealed information.

Purpose: Help readers recall who a character is without spoilers.

Value: Adds value without breaking the spoiler boundary.

Expected functionality:
- Ask about this chapter.
- Entity summaries at the reader's progression.
- Strict context filtering and refusal when context is unrevealed.

Related modules: ai, reader

Dependencies: spoiler engine, local AI runtime, FI-001

Technical considerations: Context assembly filters before retrieval and before generation. Test with adversarial prompts.

Security and privacy: Highest-risk AI surface. Requires a leak suite and a separate consent toggle.

Platform considerations: Desktop and Android.

Acceptance criteria:
- A reader asking about an unrevealed character gets no information and no hint of existence.
- Disabling AI removes the feature completely.

Related requirements: R-14.15, R-11.1

Notes on partial implementation: Proposal. Reader AI is not required for MVP.

## FI-035 Spoiler audit report export

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: low · Category: Spoiler

Exportable audit findings for review and archiving.

Purpose: Share a review checklist or keep release evidence.

Value: Supports editorial QA.

Expected functionality:
- Export audit results as Markdown or PDF with paths, conditions, and severity.

Related modules: spoiler, export

Dependencies: spoiler audit

Technical considerations: Reports quote restricted text, so export requires author confirmation.

Security and privacy: Exports are author-only artifacts. Warn before writing them to a shared folder.

Platform considerations: Desktop.

Acceptance criteria:
- A report can cover one canon branch.
- The interface warns that the report contains spoilers.

Related requirements: R-10.10

Notes on partial implementation: Proposal.

## FI-036 External AI provider support

Status: PROPOSED · Phase: unassigned · Priority: low · Category: AI

Optional adapters for remote AI services with explicit consent.

Purpose: Let authors use a paid or self-hosted remote model if they choose.

Value: Flexibility without weakening the local default.

Expected functionality:
- Per-provider configuration and explicit opt-in.
- Redaction preview before sending.
- Credential storage, request log, and a disable switch.

Related modules: ai

Dependencies: local AI manager, security review

Technical considerations: Network calls violate the default and must be off until enabled, per project and per operation.

Security and privacy: Highest privacy risk. Needs a threat-model update and a visible data-flow preview. Requires owner approval under R-29.2.

Platform considerations: All platforms.

Acceptance criteria:
- No request leaves the machine unless the author enabled a provider for that operation.
- A preview lists exactly what would be sent.

Related requirements: R-14.15, R-29.2

Notes on partial implementation: Proposal only. External processing needs owner approval.

## FI-037 AI translation of project content

Status: PROPOSED · Phase: unassigned · Priority: low · Category: AI

Assist translating chapters or wiki entries while preserving structure.

Purpose: Support multilingual authors and editions.

Value: Extends reach.

Expected functionality:
- Draft translations into new documents.
- Glossary from the wiki.
- Human review workflow that never overwrites the source.

Related modules: ai, editor, wiki

Dependencies: local AI runtime, findings center

Technical considerations: Chunk by scene and keep IDs. Store a translation as an alternate document or branch.

Security and privacy: Translations are AI output and require review before export.

Platform considerations: Desktop.

Acceptance criteria:
- A translation never modifies source text.
- Glossary terms apply consistently or are flagged.

Related requirements: R-14.12

Notes on partial implementation: Proposal.

## FI-038 AI plugin workflows

Status: DEFERRED · Phase: post-MVP wave 4 · Priority: medium · Category: AI

Allow plugins to run AI tasks through the host with permissions.

Purpose: Extend AI features without changing core.

Value: Community innovation under control.

Expected functionality:
- Task submission with host routing, findings return, cancellation, and permission checks.
- No direct model access.

Related modules: plugins, ai

Dependencies: FI-001, FI-004, local AI manager

Technical considerations: Plugins call host APIs, never sockets or model files directly.

Security and privacy: Inherit AI consent. A plugin cannot enable AI. Outputs are findings, not edits.

Platform considerations: Desktop and Android.

Acceptance criteria:
- With AI off, every plugin AI call fails.
- A plugin cannot bypass spoiler filtering on context.

Related requirements: R-16.7, R-14.15

Notes on partial implementation: Deferred with the plugin platform.

## FI-039 Advanced semantic search

Status: DEFERRED · Phase: post-MVP wave 3 · Priority: medium · Category: AI

Embedding-based search and related-content suggestions beyond conventional search.

Purpose: Find thematic connections across a long project.

Value: Better research and continuity work.

Expected functionality:
- Local embeddings per project.
- Incremental index, filters, and result explanations.
- Disabled whenever AI is off.

Related modules: search, ai

Dependencies: local AI runtime, project index

Technical considerations: Index invalidation on edits. Chunking strategy. Storage size.

Security and privacy: The index is local and per project. Deleted content is purged. AI off removes the index path entirely.

Platform considerations: Desktop; Android search limited.

Acceptance criteria:
- With AI off, no index exists and semantic queries are unavailable.
- Deleting a scene removes its vectors.

Related requirements: R-6.20, R-14.10

Notes on partial implementation: Not started. Conventional search is later MVP work.

## FI-040 AI evaluation harness

Status: DEFERRED · Phase: post-MVP wave 3 · Priority: medium · Category: AI

Repeatable local evaluations for extraction, structured output, dates, context fidelity, and spoiler adherence.

Purpose: Help authors pick a model that works for their tasks.

Value: Honest, task-specific guidance instead of leaderboards.

Expected functionality:
- Synthetic fixture projects and per-model results.
- Exportable report with a clear scope statement.

Related modules: ai

Dependencies: local AI manager

Technical considerations: Fixtures must not leak author content.

Security and privacy: Evaluations run locally and results stay local.

Platform considerations: Desktop.

Acceptance criteria:
- A model can be evaluated on entity extraction with a scored report.
- Results are labelled task-specific, not universal.

Related requirements: R-14.16

Notes on partial implementation: Not started.

## FI-041 High contrast and color-blind themes

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: medium · Category: Accessibility

Additional themes and palette controls with verified contrast.

Purpose: Make the interface usable for low-vision and color-blind authors.

Value: Accessibility promise.

Expected functionality:
- High contrast light and dark themes.
- Color-blind-safe indicators.
- Custom accent and a contrast checker.

Related modules: themes, accessibility

Dependencies: theme system

Technical considerations: Automated contrast tests on tokens. Visual regression captures.

Security and privacy: No information conveyed by color alone.

Platform considerations: All platforms.

Acceptance criteria:
- Every text pair meets 4.5:1 or is marked large text.
- Status indicators remain distinguishable without hue.

Related requirements: R-20.2

Notes on partial implementation: Base themes exist; extra palettes do not.

## FI-042 Screen-reader certification

Status: DEFERRED · Phase: post-MVP wave 3 · Priority: medium · Category: Accessibility

Audit and fixes for NVDA, JAWS, VoiceOver, and TalkBack.

Purpose: Guarantee a usable writing path without sight.

Value: Real inclusion, not a checkbox.

Expected functionality:
- Keyboard-only writing.
- Announcements for save and errors.
- Binder navigation, dialog focus, and documented shortcuts.

Related modules: accessibility, editor

Dependencies: accessibility audit

Technical considerations: Requires manual testing with real assistive technology. Automated checks are insufficient.

Security and privacy: No new data collection.

Platform considerations: Windows, macOS, Android.

Acceptance criteria:
- A chapter can be created, written, saved, and reopened with a screen reader alone.
- Focus order is documented and tested.

Related requirements: R-20.1

Notes on partial implementation: Not started.

## FI-043 Shortcut profiles and visual editor

Status: DEFERRED · Phase: post-MVP wave 1 · Priority: medium · Category: Accessibility

Word, Scrivener, and Obsidian-inspired profiles with conflict detection.

Purpose: Reduce switching friction.

Value: Faster onboarding for experienced writers.

Expected functionality:
- Profiles and per-command remapping.
- Conflict warnings, reset, and import or export.

Related modules: settings, accessibility

Dependencies: command registry

Technical considerations: Central command registry. Shortcuts stored per profile.

Security and privacy: Shortcuts cannot bypass permission or spoiler checks.

Platform considerations: Desktop primary; Android with hardware keyboards.

Acceptance criteria:
- A profile can be applied and reset.
- Conflicting bindings are reported before save.

Related requirements: R-20.1

Notes on partial implementation: Not started.

## FI-044 Localization and right-to-left support

Status: PROPOSED · Phase: unassigned · Priority: medium · Category: Platform

Translated interface and RTL layout.

Purpose: Serve non-English authors.

Value: Accessibility and reach.

Expected functionality:
- Message catalogs and plural rules.
- RTL mirroring and locale-aware dates and numbers.
- Font fallbacks.

Related modules: all

Dependencies: UI string extraction

Technical considerations: String extraction is cheap early and expensive later. Plan it before more interface ships.

Security and privacy: No locale data leaves the device.

Platform considerations: All platforms.

Acceptance criteria:
- Arabic or Hebrew layout mirrors correctly.
- Every user-facing string has a catalog entry.

Related requirements: R-9.2

Notes on partial implementation: Proposal. Interface is English only.

## FI-045 Dyslexia-friendly typography options

Status: PROPOSED · Phase: unassigned · Priority: low · Category: Accessibility

Additional reading and writing fonts, spacing, and measure presets.

Purpose: Make long sessions comfortable for more authors.

Value: Practical accessibility.

Expected functionality:
- OpenDyslexic-class font option.
- Letter and line spacing, ruler, and tinted background.

Related modules: editor, reader, settings

Dependencies: typography settings

Technical considerations: Bundle only OFL-licensed fonts and verify licenses.

Security and privacy: No external font loading.

Platform considerations: All platforms.

Acceptance criteria:
- A preset changes font, spacing, and background together.
- Bundled fonts ship with licenses.

Related requirements: R-20.2

Notes on partial implementation: Proposal.

## FI-046 Incremental index and cache management

Status: PARTIALLY_IMPLEMENTED · Phase: post-MVP wave 1 · Priority: high · Category: Performance

Configurable indexing, caching, and thumbnails for large projects.

Purpose: Keep the editor responsive as projects grow.

Value: Supports series with hundreds of chapters.

Expected functionality:
- Background index queue with change detection.
- Cache size limits and thumbnail store.
- Manual rebuild and progress UI.

Related modules: search, performance, storage

Dependencies: manuscript index

Technical considerations: SQLite FTS and file mtimes. Bounded worker pool. Cancel work when typing.

Security and privacy: The index contains project text, is local and per project, and clears on delete.

Platform considerations: Office laptops first; Android tuned separately.

Acceptance criteria:
- A 500-chapter project opens without indexing all text first.
- Cache limits are enforced and visible.

Related requirements: R-5.4, R-6.18

Notes on partial implementation: Incremental indexing, FTS queries, lazy editor surfaces, and low-resource behavior exist. Background scheduling, cache limits, thumbnail storage, and rebuild progress remain.

## FI-047 Large-project virtualization

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: medium · Category: Performance

Virtualized binder, search results, and graphs for very large projects.

Purpose: Avoid interface stalls with thousands of items.

Value: Reliability for series bibles.

Expected functionality:
- Windowed lists and paged queries.
- Background counts.

Related modules: ui, performance

Dependencies: FI-046

Technical considerations: Virtualize long lists with stable keys and avoid layout thrash.

Security and privacy: No change to access control.

Platform considerations: Desktop and tablet.

Acceptance criteria:
- A 10,000-entry binder scrolls at interactive frame rates.
- Counts load without blocking first paint.

Related requirements: R-5.4

Notes on partial implementation: Proposal.

## FI-048 Android tablet stylus and pressure support

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: medium · Category: Maps

Pressure, tilt, and palm rejection for map and graph editing.

Purpose: Make tablet drawing feel native.

Value: Android tablet parity.

Expected functionality:
- Stylus events, pressure curves, palm rejection, eraser, and hover preview.

Related modules: maps, graphs, android

Dependencies: Android shell, map editor

Technical considerations: Tauri webview touch support must be validated. A native plugin may be required.

Security and privacy: No access to other applications' stylus data.

Platform considerations: Android tablets with stylus.

Acceptance criteria:
- A pressure-sensitive brush changes width smoothly.
- Palm contact does not draw while a stylus is active.

Related requirements: R-13.10

Notes on partial implementation: Android shell and debug APK exist. Stylus capture, pressure, and palm rejection are not started.

## FI-049 Quick capture for Android

Status: PROPOSED · Phase: unassigned · Priority: low · Category: Platform

Share sheet and quick note capture into a project.

Purpose: Capture ideas away from the desk.

Value: Mobile-first moments.

Expected functionality:
- Share target and offline queue.
- Project picker and sync on reconnect.

Related modules: android, sync

Dependencies: Android shell, sync

Technical considerations: Queue stored locally. Conflict rules apply on arrival.

Security and privacy: Notes stay local until sync.

Platform considerations: Android phones.

Acceptance criteria:
- A shared note appears in the chosen project after sync.
- Offline capture survives app restart.

Related requirements: R-4.6

Notes on partial implementation: Proposal.

## FI-050 Manuscript branching and alternates

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: medium · Category: Writing

Named alternate versions of chapters or whole books.

Purpose: Explore revisions without duplicating projects.

Value: Creative flexibility.

Expected functionality:
- Branch from a document or chapter.
- Compare and merge selected changes.
- Promote a branch to main.

Related modules: editor, versions

Dependencies: version store, stable IDs

Technical considerations: Branch identity and provenance in metadata. Manual merge first.

Security and privacy: Branches inherit spoiler conditions. Reader views use main unless chosen.

Platform considerations: All platforms.

Acceptance criteria:
- A branch can be created, edited, compared, and promoted.
- Main manuscript is unchanged until promotion.

Related requirements: R-7.9

Notes on partial implementation: Architecture noted; not implemented.

## FI-051 Project statistics and goal history

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: low · Category: Writing

Long-term writing history, streaks, and per-project goals.

Purpose: Motivation and planning over months.

Value: Beyond the MVP counters.

Expected functionality:
- Daily history and streaks.
- Goals per book and CSV export.

Related modules: editor, statistics

Dependencies: manuscript index

Technical considerations: Append daily aggregates locally. Avoid per-keystroke writes.

Security and privacy: History stays local. No comparison with other users.

Platform considerations: Desktop and Android.

Acceptance criteria:
- History survives restarts and shows words per day.
- Goals can be disabled entirely.

Related requirements: R-7.5

Notes on partial implementation: Basic counts only in Phase 1.

## FI-052 Revision mode and snapshot comparison

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: medium · Category: Writing

Compare drafts and mark revisions.

Purpose: Structural editing without a second tool.

Value: Better revision workflow.

Expected functionality:
- Side-by-side diff and inline marks.
- Accept or reject a change.
- Snapshot labels.

Related modules: editor, versions

Dependencies: version store

Technical considerations: Word-level diff performance. Manual merge.

Security and privacy: Diff views respect spoiler settings.

Platform considerations: Desktop.

Acceptance criteria:
- Two snapshots can be compared without restoring either.
- Accepting changes creates a new snapshot.

Related requirements: R-7.8

Notes on partial implementation: Version list and restore exist; comparison does not.

## FI-053 Fuzzing and property tests for storage

Status: PROPOSED · Phase: unassigned · Priority: medium · Category: Quality

Fuzz front matter, manifests, archives, and sync payloads.

Purpose: Catch crashes and path escapes before release.

Value: Security and robustness.

Expected functionality:
- cargo-fuzz targets for each parser.
- Property tests for round-trips.
- A corpus of malicious archives.

Related modules: core, security

Dependencies: CI

Technical considerations: Nightly runs with bounded time. Small corpus.

Security and privacy: Findings filed privately until fixed.

Platform considerations: Linux CI.

Acceptance criteria:
- Every parser has a fuzz target.
- A known corpus of malicious archives is rejected.

Related requirements: R-25.10, R-22.4

Notes on partial implementation: Proposal.

## FI-054 Android CI and device test matrix

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: high · Category: Quality

Robolectric plus emulator and device tests for Android.

Purpose: Verify the mobile promise before shipping it.

Value: Prevents an unverified platform.

Expected functionality:
- JVM tests, emulator smoke, LAN sync test, and stylus checks where available.

Related modules: android, testing

Dependencies: Android shell

Technical considerations: Robolectric for interface logic, emulator for hardware, and a small device matrix.

Security and privacy: Synthetic fixtures only.

Platform considerations: Android phones and tablets.

Acceptance criteria:
- CI builds and tests Android on every change.
- A documented matrix lists verified devices.

Related requirements: R-25.2, R-25.3

Notes on partial implementation: Not started. No SDK in the current environment.

## FI-055 Release signing and updater channels

Status: DEFERRED · Phase: post-MVP wave 3 · Priority: medium · Category: Distribution

Signed builds and stable, beta, and development channels.

Purpose: Deliver updates without weakening trust.

Value: Secure distribution through GitHub Releases.

Expected functionality:
- Signing keys and channel manifests.
- Signature verification and user-confirmed install.
- Rollback.

Related modules: release

Dependencies: updater

Technical considerations: Tauri updater plugin with offline keys and reproducible builds.

Security and privacy: No automatic install without consent. Verify signatures before applying.

Platform considerations: Desktop; Android APK signing.

Acceptance criteria:
- An unsigned or tampered update is rejected.
- A channel can be switched without data migration.

Related requirements: R-27.4

Notes on partial implementation: Updater not implemented.

## FI-056 Performance budgets without telemetry

Status: PROPOSED · Phase: unassigned · Priority: low · Category: Performance

Local profiling tools and documented budgets.

Purpose: Find regressions without collecting user data.

Value: Performance work without telemetry.

Expected functionality:
- Bench harness with synthetic projects.
- Performance budgets in CI.
- A manual profiler guide.

Related modules: performance, ci

Dependencies: CI

Technical considerations: Benchmarks use fixed synthetic data and compare against thresholds.

Security and privacy: No user data and no network.

Platform considerations: Linux CI primarily.

Acceptance criteria:
- Benchmarks fail CI when a budget regresses.
- Synthetic projects cover 1,000 chapters.

Related requirements: R-25.6

Notes on partial implementation: Proposal.

## FI-057 Collaboration conflict retention

Status: DEFERRED · Phase: post-MVP wave 3 · Priority: medium · Category: Collaboration

Keep unresolved collaboration differences indefinitely for manual review.

Purpose: Never lose a contributor's text.

Value: Trust in shared projects.

Expected functionality:
- A conflict store that expires only on explicit action.
- Export both versions.

Related modules: sync, collaboration

Dependencies: FI-006, conflict model

Technical considerations: Content-addressed blobs with disk quota warnings.

Security and privacy: Retained text is access-controlled by project roles.

Platform considerations: All platforms with sync.

Acceptance criteria:
- Both sides remain available after a session ends.
- Only explicit action deletes a retained conflict.

Related requirements: R-19.1

Notes on partial implementation: Deferred with collaboration.

## FI-058 Reader Mode personal annotations

Status: DEFERRED · Phase: post-MVP wave 2 · Priority: low · Category: Reader

Highlights and notes stored in a reader profile.

Purpose: Let readers keep reactions without touching the manuscript.

Value: Useful for beta readers and the author's own reading passes.

Expected functionality:
- Highlights against stable scene IDs.
- Private notes with export.
- Spoiler-safe storage.

Related modules: reader

Dependencies: reader profiles

Technical considerations: Anchors survive edits through re-anchoring. Notes never enter the manuscript.

Security and privacy: Notes are private to the profile and exports are explicit.

Platform considerations: Desktop and Android.

Acceptance criteria:
- A reader note survives a chapter reorder by ID.
- An author-only annotation never appears in a reader export.

Related requirements: R-11.1

Notes on partial implementation: Proposal.
