# Requirements index

Traceability index for the Istorya master development directive. Every approved
requirement gets a stable ID. The SRS expands these statements; the MVP checklist
and Future Implementation Registry reference the same IDs. Changing a requirement
means changing this file, the SRS, and any registry entry that cites it.

Columns: ID, requirement, MVP phase (or `post-MVP`).

## 1. Product identity and constraints

| ID | Requirement | Phase |
|---|---|---|
| R-1.1 | Free, open-source, Apache-2.0, usable offline, no telemetry, no automatic data upload | 1 |
| R-1.2 | Desktop (Windows, Linux, macOS) first, Android phones and tablets second | 1+5 |
| R-1.3 | Official distribution through GitHub Releases only | 6 |
| R-1.4 | No mandatory paid hosting, subscription, commercial API, or paid service | 1 |
| R-1.5 | Fiction and non-fiction across genres; long-form authoring is the core use case | 2 |

## 2. Project records and process

| ID | Requirement | Phase |
|---|---|---|
| R-2.1 | Maintain SRS, roadmap, Future Implementation Registry (MD + YAML), MVP checklist, post-MVP roadmap, progress record, architecture and specs | 1 |
| R-2.2 | Every deferred feature has a permanent ID and the required registry fields and status | 1 |
| R-2.3 | Registry statuses: PROPOSED, APPROVED, DEFERRED, READY, IN_PROGRESS, BLOCKED, PARTIALLY_IMPLEMENTED, IMPLEMENTED, TESTED, COMPLETED, CANCELLED | 1 |
| R-2.4 | No feature is COMPLETED without meeting acceptance criteria and tests | 1 |
| R-2.5 | Contributors consult requirements, roadmap, registry, and ADRs before work; propose new deferred items | 1 |
| R-2.6 | MVP completion requires explicit owner confirmation against the checklist | 6 |
| R-2.7 | Post-MVP work starts only after owner authorization of features or waves | post-MVP |

## 3. Technology stack

| ID | Requirement | Phase |
|---|---|---|
| R-3.1 | Rust for core application logic and data access | 1 |
| R-3.2 | Tauri 2 application shell for desktop; verify Android capabilities before committing | 1 |
| R-3.3 | React + TypeScript frontend, dedicated responsive Android interface | 1 |
| R-3.4 | SQLite for structured data; Markdown for manuscript; asset folders for binaries | 1 |
| R-3.5 | Local AI through llama.cpp/GGUF, Ollama, LM Studio; no bundled weights | 3 |
| R-3.6 | Shared business logic, models, and project format across desktop and Android where practical | 1 |
| R-3.7 | Stack changes require an ADR and owner approval when architectural | 1 |
| R-3.8 | Dependencies reviewed for maintenance, security, compatibility, license; avoid unnecessary ones | 1 |

## 4. Platform, workspaces, onboarding

| ID | Requirement | Phase |
|---|---|---|
| R-4.1 | One local user profile per installation | 1 |
| R-4.2 | Multiple workspaces; multiple projects per workspace; project library | 1 |
| R-4.3 | Open existing project folders or portable packages from the file system | 1 |
| R-4.4 | User-configurable project directories | 1 |
| R-4.5 | Guided first-launch setup: theme, project directory, AI opt-in, create/import, optional pairing, preferences | 1 |
| R-4.6 | Android pairs by QR over the same Wi-Fi network; offline editing; sync on reconnect | 5 |
| R-4.7 | Android tablet map and graph creation, not view-only | 4 |
| R-4.8 | Desktop acts as local sync host, including while minimized | 5 |

## 5. Performance and resources

| ID | Requirement | Phase |
|---|---|---|
| R-5.1 | Target ordinary 2023 office laptop; feature-complete on 8 GB RAM class hardware | 1 |
| R-5.2 | Hardware detection with GPU acceleration where available and CPU fallback | 1+3 |
| R-5.3 | Configurable low-resource mode: reduced background work, deferred indexing, simpler rendering, fewer concurrent jobs | 1 |
| R-5.4 | Lazy loading, incremental indexing, background task prioritization, configurable caching, thumbnail management | 2 |
| R-5.5 | Memory-conscious map and graph rendering | 4 |
| R-5.6 | Background work never blocks writing; active editor has priority | 1 |

## 6. Storage and data integrity

| ID | Requirement | Phase |
|---|---|---|
| R-6.1 | Markdown holds manuscript chapters, scenes, and independent writing documents | 1 |
| R-6.2 | SQLite holds wiki, relationships, custom fields, references, reveal conditions, canon branches, settings | 1 |
| R-6.3 | Asset folders hold images, maps, attachments, imported resources | 1 |
| R-6.4 | Project metadata and configuration files hold format and reconstruction information | 1 |
| R-6.5 | Each project has its own SQLite database | 1 |
| R-6.6 | Hierarchy: workspace > project > story > book/volume > chapter > scene; research, notes, other resources | 1 |
| R-6.7 | Each chapter is its own Markdown file; scenes may be nested Markdown files | 1 |
| R-6.8 | Standard Markdown, optional YAML front matter, complex metadata in SQLite | 1 |
| R-6.9 | Manuscript files remain readable and editable in ordinary Markdown editors | 1 |
| R-6.10 | Rich-text editing without requiring Markdown syntax from the author | 2 |
| R-6.11 | Stable identifiers for chapters and scenes, independent of titles | 1 |
| R-6.12 | Database transactions, schema versioning, migration tracking, pre-migration backups | 1 |
| R-6.13 | Integrity checks, recovery procedures, safe automatic repairs; confirmation before destructive repair | 1 |
| R-6.14 | Monitor external file and Markdown changes; auto-reconcile safe changes; ask on risky ones | 2 |
| R-6.15 | Hierarchical canon branches with inheritance and overrides | 2 |
| R-6.16 | Project-relative paths by default; explicitly linked external resources where necessary | 1 |
| R-6.17 | Versioned project formats with minimum compatible application version | 1 |
| R-6.18 | Lazy loading, database indexes, efficient chapter loading, configurable cache | 2 |
| R-6.19 | Unified search across manuscript, wiki, relationships, research, maps, attachments | 2 |
| R-6.20 | Semantic search and AI indexing disabled whenever AI is disabled | 3 |
| R-6.21 | Document project structure, schema, formats, migrations, recovery | 1 |

## 7. Editor and writing

| ID | Requirement | Phase |
|---|---|---|
| R-7.1 | Three-panel layout: binder, editor, inspector; optional statistics panel | 1 |
| R-7.2 | Resize, hide, restore, rearrange panels; tabs; split views; saved and default layouts | 2 |
| R-7.3 | Rich-text editor; chapter and scene management; multiple books and volumes | 2 |
| R-7.4 | Custom chapter and scene statuses | 2 |
| R-7.5 | Word and character counts, reading time, daily/session goals, streaks, per-day/week/month progress | 2 |
| R-7.6 | Distraction-free mode, focus mode, typewriter scrolling, focus highlighting | 2 |
| R-7.7 | Editor background, fonts, typography customization | 2 |
| R-7.8 | Built-in version history: inspect and recover earlier content; author controls versions | 1 |
| R-7.9 | Architecture accommodates manuscript branching and alternative versions | 2 |
| R-7.10 | Spellcheck, grammar, punctuation, and wiki continuity checks | 3 |
| R-7.11 | AI never modifies the manuscript without explicit approval; no automatic prose rewriting as a core requirement | 3 |

## 8. Wiki and worldbuilding

| ID | Requirement | Phase |
|---|---|---|
| R-8.1 | Built-in entity types: character, location, nation, organization, species, creature, item, weapon, magic/technology, event, era, religion, language, concept, custom | 2 |
| R-8.2 | Custom categories, reusable templates, template inheritance, field overrides, validation, required fields, defaults, sections, layouts | 2 |
| R-8.3 | Field types: text, rich text, number, date, boolean, dropdown, multiselect, entity reference, image/attachment, URL, list, table | 2 |
| R-8.4 | Configurable character profiles covering identity, appearance, personality, background, abilities, relationships, goals, secrets, development, arcs, appearances, images, references, author notes | 2 |
| R-8.5 | Relationships: custom names, directional/bidirectional, descriptions, dates, reveal conditions, canon branches, historical/alternate versions | 2 |
| R-8.6 | Wiki entries reference documents, URLs, notes, and manuscript passages | 2 |

## 9. Entities and automatic linking

| ID | Requirement | Phase |
|---|---|---|
| R-9.1 | Permanent internal entity IDs independent of display names | 2 |
| R-9.2 | Names, aliases, Unicode/multilingual names, custom fields, relationships, attachments, references, reveal conditions, canon status, version history | 2 |
| R-9.3 | Detect names and aliases in manuscript; auto-link unambiguous matches, suggest uncertain ones | 2 |
| R-9.4 | Manual linking, ambiguity resolution, per-occurrence exceptions, configurable matching, links survive rename | 2 |
| R-9.5 | Hybrid link storage: readable Markdown-compatible references plus structured metadata | 2 |
| R-9.6 | Rename never breaks references; delete warns, preserves unresolved links, offers replace/remove, never deletes prose | 2 |
| R-9.7 | Graph nodes and map markers reference wiki entities, never duplicate entity data | 4 |

## 10. Spoiler and progression engine

| ID | Requirement | Phase |
|---|---|---|
| R-10.1 | Central spoiler engine governs every read, display, search, export, AI, plugin, and cache path | 3 |
| R-10.2 | Five visibility states: public, progression-locked, author-only, hidden indefinitely, custom; inheritance with field overrides | 3 |
| R-10.3 | Reveal conditions by chapter, scene, book, event, manual reveal, custom markers; nested AND/OR/NOT | 3 |
| R-10.4 | Conditions apply independently to fields, relationships, and source references | 3 |
| R-10.5 | Per-canon-branch progression; stable chapter/scene IDs; restructuring produces a progression-impact report | 3 |
| R-10.6 | Multiple independent reader profiles per project | 3 |
| R-10.7 | Author controls: manual reveal/conceal, temporary overrides, reset, preview as reader, preview by branch, audit history, revert | 3 |
| R-10.8 | Filter before reaching reader-facing interfaces: entries, search, suggestions, autocomplete, history, recents, related items, counts, graphs, markers, notifications, summaries, AI context, exports, plugins, caches | 3 |
| R-10.9 | Hide existence of unrevealed entities by default; reader components never receive filtered data | 3 |
| R-10.10 | Spoiler Audit tool covering fields, relationships, references, graphs, maps, summaries, AI outputs, reader exports | 3 |
| R-10.11 | Dedicated spoiler-leak test suite; confirmed leak blocks release | 3+6 |

## 11. Reader mode

| ID | Requirement | Phase |
|---|---|---|
| R-11.1 | Spoiler-safe reading: filtered wiki sidebar, navigation, search, graphs, bookmarks, annotations | 3 |
| R-11.2 | Independent reader profiles with individual progress, automatic and manual progression | 3 |
| R-11.3 | Author spoiler-preview mode | 3 |
| R-11.4 | Layouts: book, continuous scrolling, distraction-free; font/theme/spacing/background/typography/full-screen preferences | 3 |
| R-11.5 | Spoiler-filtered exports to PDF, EPUB, HTML with appendices and references; spoiler-safe companion guide exports | 5 |

## 12. Visualizations

| ID | Requirement | Phase |
|---|---|---|
| R-12.1 | Character relationship maps, family trees, faction maps, geography relationships, timelines, event dependencies, knowledge graphs | 4 |
| R-12.2 | Automatic, freeform, hierarchical, circular, and timeline layouts; node shapes, icons, colors, filters | 4 |
| R-12.3 | Bidirectional wiki sync; confirmation before destructive graph edits | 4 |
| R-12.4 | Visualization data obeys spoiler and canon restrictions | 4 |

## 13. Fantasy map editor

| ID | Requirement | Phase |
|---|---|---|
| R-13.1 | World, continent, country, region maps; architecture allows cities, dungeons, interiors, battle maps later | 4 |
| R-13.2 | Terrain, mountains, forests, deserts, rivers, lakes, oceans, biomes, roads, borders, labels, icons, layers, opacity, grids, assets, undo/redo, version history | 4 |
| R-13.3 | Import as background with overlays, automatic conversion where feasible, manual tracing; explain incomplete conversion | 4 |
| R-13.4 | Hybrid vector/raster, resolution-independent coordinates, square/hex/custom grids, brushes, textures, presets | 4 |
| R-13.5 | Layers with groups, nesting, visibility, locking, opacity, order, blend modes, duplication, naming, import/export, templates | 4 |
| R-13.6 | Bundled free/open assets and user imports; license and attribution tracking; never assume redistribution rights | 4 |
| R-13.7 | Parent-child maps, wiki-linked markers, entity creation from markers, optional coordinates/scale/distance/elevation/area/routes/fictional units | 4 |
| R-13.8 | Automatic snapshots, named versions, comparison, layer/whole-map restore, version descriptions | 4 |
| R-13.9 | Export PNG/JPEG/SVG where applicable/PDF, high resolution, transparency, layer selection, custom dimensions, print layout, legends, scale | 4 |
| R-13.10 | Map editing on desktop and Android tablets with touch, stylus, pressure, keyboard, mouse | 4 |
| R-13.11 | Progression-dependent marker visibility and reader preview at a chosen progression point | 4 |
| R-13.12 | Continuity warnings when geography conflicts with manuscript, wiki, or history | 4 |

## 14. Local AI

| ID | Requirement | Phase |
|---|---|---|
| R-14.1 | AI is local by default; users install models; Istorya does not bundle or download weights | 3 |
| R-14.2 | Explicit opt-in in onboarding; declining disables all AI application-wide at the service layer | 3 |
| R-14.3 | Disabling AI blocks panels, checks, extraction, recognition, embeddings, semantic search, indexing, continuity, summaries, recommendations, background jobs, model loading, runtime init, local/external requests, plugin AI | 3 |
| R-14.4 | Non-AI features keep working when AI is off; re-enable only by explicit user action | 3 |
| R-14.5 | Automated tests verify complete AI inactivity after opt-out | 3 |
| R-14.6 | Support GGUF/llama.cpp, Ollama, LM Studio; runtime/model detection and manual registration | 3 |
| R-14.7 | Central Local AI Manager: detection, connection, registration, compatibility, task assignments, availability | 3 |
| R-14.8 | Task-specific assignments for reasoning, writing analysis, extraction, recognition, embeddings, summarization, continuity, research, classification; per-project overrides | 3 |
| R-14.9 | Compatibility registry and resource manager: hardware detection, estimates, avoid concurrent loads, idle unload, concurrency, presets | 3 |
| R-14.10 | Isolated per-project AI index with incremental updates and inspectable context sources | 3 |
| R-14.11 | Session context, project knowledge, persistent user instructions with reusable profiles | 3 |
| R-14.12 | Assistants: writing, continuity, worldbuilding, research, import, project; global and per-feature toggles | 3 |
| R-14.13 | Findings Center: findings with source, confidence, severity, resolution; accept/reject/dismiss/postpone/filter/group/track | 3 |
| R-14.14 | Scheduling: manual, after save, after N edits, on close, interval, before export; non-blocking with cancel/timeout/retry/local logs | 3 |
| R-14.15 | Granular AI permissions; author vs reader access; spoiler enforcement; external processing opt-in; Security Dashboard | 3 |
| R-14.16 | Task-specific evaluations: extraction, structured output, date conflicts, context fidelity, summarization, spoiler adherence | 3 |

## 15. Import, export, book production

| ID | Requirement | Phase |
|---|---|---|
| R-15.1 | Import DOCX, DOC, PDF, TXT, Markdown, HTML, EPUB, ODT, RTF | 5 |
| R-15.2 | Automatic organization, AI-assisted structure proposal requiring approval, chapter-first import with separate extraction | 5 |
| R-15.3 | Never silently replace project data during import | 5 |
| R-15.4 | Export PDF, DOCX, EPUB, HTML for selection, book, or project | 5 |
| R-15.5 | Book production: title, copyright, dedication, preface, foreword, TOC, numbering, headers/footers, templates, print-ready PDF | 5 |

## 16. Plugins

| ID | Requirement | Phase |
|---|---|---|
| R-16.1 | Plugin browser for official, community, locally imported plugins | post-MVP |
| R-16.2 | Sandboxed execution: WASM for Rust plugins, restricted JS/TS runtime; no unrestricted OS access | post-MVP |
| R-16.3 | Granular project-specific read/write permissions; required/optional/conditional; inspect, restrict, revoke | post-MVP |
| R-16.4 | Plugin metadata: developer, versions, platforms, permissions, dependencies, license, changelog, repository, integrity; trust labels that are not safety guarantees | post-MVP |
| R-16.5 | User-controlled updates, compatibility/dependency checks, rollback, backup before data-changing updates | post-MVP |
| R-16.6 | TS and Rust SDK with panels, editor, wiki types, graphs, maps, import/export, AI, commands, settings, docs, templates | post-MVP |
| R-16.7 | Plugins inherit security, privacy, isolation, spoiler, and AI opt-out rules; no raw SQLite; safe mode; resource limits; termination | post-MVP |

## 17. Local synchronization

| ID | Requirement | Phase |
|---|---|---|
| R-17.1 | QR pairing, same Wi-Fi, secure local connection, revocable devices, project-specific access | 5 |
| R-17.2 | Automatic and manual sync, selected projects, offline edits, reconnect sync, desktop host in background | 5 |
| R-17.3 | Encrypted transport, secure credential storage, optional encrypted backups/project encryption, optional app lock, optional project password | 5 |
| R-17.4 | Conflict handling preserves both versions, paragraph-level comparison, side-by-side review, manual merge, resolution records | 5 |
| R-17.5 | Encrypted manual transfer packages for USB and similar media | 5 |

## 18. Backups, recovery, archiving

| ID | Requirement | Phase |
|---|---|---|
| R-18.1 | Configurable automatic and manual backups: before major changes, schedules, after edits, before sync/import/export | 5 |
| R-18.2 | Restore individual files, chapters, books, projects; compare versions without restoring | 5 |
| R-18.3 | Archive deleted stories, wiki entries, and resources; default permanent deletion after 60 days, configurable; restore or delete early | 5 |
| R-18.4 | Portable packages with manuscripts, wiki, maps, assets, metadata; full backups include history, settings, recoverable data, AI indexes | 5 |

## 19. Collaboration (future)

| ID | Requirement | Phase |
|---|---|---|
| R-19.1 | Architecture anticipates simultaneous editing, contributors, comments, suggested revisions, roles, invitations, ownership, activity logs, approval workflows | post-MVP |
| R-19.2 | No paid collaboration hosting; local network and peer-to-peer first, self-hosted later | post-MVP |

## 20. Accessibility and customization

| ID | Requirement | Phase |
|---|---|---|
| R-20.1 | Full keyboard navigation, custom shortcuts, shortcut profiles and visual editor, screen-reader support | 1+6 |
| R-20.2 | High contrast, interface scaling, font customization, reduced motion, color-blind-safe indicators, accessible labels | 1+6 |
| R-20.3 | Configurable themes and layouts | 1+5 |

## 21. Autosave and crash recovery

| ID | Requirement | Phase |
|---|---|---|
| R-21.1 | Autosave manuscript after five seconds of inactivity | 1 |
| R-21.2 | Crash detection, recovery screen, review and restore of recoverable data | 1 |
| R-21.3 | Local diagnostics only; no automatic upload; copyable report and manual GitHub issue submission | 1 |

## 22. Security

| ID | Requirement | Phase |
|---|---|---|
| R-22.1 | Evaluate Skill Security Reviewer, Cloudflare Security Audit, CodeRabbit-style review; verify availability and pin reviewed versions | 1+6 |
| R-22.2 | Review third-party skills before installation for malicious instructions, scripts, obfuscation, credential theft, exfiltration | 1 |
| R-22.3 | Security-focused review for significant changes, PR review, architectural audits, auth, plugin sandbox, AI and filesystem testing | 1+6 |
| R-22.4 | No external transfer without authorization, no telemetry, no auto crash uploads, no unrestricted plugin/AI access | 1 |
| R-22.5 | No cross-project leakage, spoiler bypass, unsafe file operations, or silent destructive changes | 1 |
| R-22.6 | Dependency and tooling audit before releases; least privilege | 6 |

## 23. MVP scope

| ID | Requirement | Phase |
|---|---|---|
| R-23.1 | MVP includes all twelve approved modules, genuinely usable | 1-6 |
| R-23.2 | Advanced module capabilities may defer only through registry entries; nothing silently removed | 1 |

## 24. Roadmap

| ID | Requirement | Phase |
|---|---|---|
| R-24.1 | Phase 1 core foundation: Rust/Tauri structure, shared models, SQLite, Markdown, workspaces, projects, autosave, onboarding, AI opt-in foundation, settings, integrity | 1 |
| R-24.2 | Phase 2 writing and knowledge: editor, chapters/scenes, wiki, fields/templates, relationships, linking, canon, versions, search | 2 |
| R-24.3 | Phase 3 story intelligence: progression, visibility, reveal conditions, profiles, spoiler-safe search, Reader Mode, audit, AI foundation, findings | 3 |
| R-24.4 | Phase 4 visual worldbuilding: relationship maps, family trees, faction maps, timelines, graphs, map editor, hierarchical maps, markers | 4 |
| R-24.5 | Phase 5 portability: import/export, book production, sync, conflicts, backup/restore, archive, themes, plugin foundations | 5 |
| R-24.6 | Phase 6 stabilization: cross-platform tests, performance, accessibility, security, migrations, backups, docs, packaging, CI, releases | 6 |

## 25. Testing

| ID | Requirement | Phase |
|---|---|---|
| R-25.1 | Unit, integration, end-to-end, acceptance tests at every stage | 1 |
| R-25.2 | Playwright for desktop workflows; WebdriverIO Tauri service if needed; Robolectric for Android; emulator/device tests for hardware features | 1+5 |
| R-25.3 | Cross-platform matrix with documented unsupported functionality | 6 |
| R-25.4 | Spoiler-leak suite covering search, autocomplete, wiki, graphs, maps, AI, exports, notifications, plugins, caches, background work | 3 |
| R-25.5 | AI opt-out suite verifying no runtime init, loading, indexing, embeddings, jobs, plugin AI, or requests | 3 |
| R-25.6 | Performance measurement for startup, project open, chapter load, autosave, search, wiki, maps, graphs, DB, memory, indexing | 6 |
| R-25.7 | Accessibility testing automated and manual | 6 |
| R-25.8 | Backup, recovery, corruption, interruption, conflict, restore, migration tests | 5+6 |
| R-25.9 | Coverage measurement with stricter targets for spoiler, auth, transactions, sync, backups, sandbox, AI opt-out | 6 |
| R-25.10 | Release gates: critical tests, no unresolved critical/high security findings, validated migrations/backups, builds, no spoiler leaks, docs | 6 |

## 26. Delivery process

| ID | Requirement | Phase |
|---|---|---|
| R-26.1 | Milestones produce working functionality, build, tests, docs, ADRs, progress and registry updates | 1 |
| R-26.2 | Inspect repository and environment before significant changes; preserve working work | 1 |
| R-26.3 | ADR for significant decisions: context, problem, options, decision, tradeoffs, consequences | 1 |
| R-26.4 | No fake implementations, placeholders marked complete, sample data as features, silent scope removal, unexplained shortcuts, paid dependencies, silent external transfer, destructive unsafeguarded changes, untested claims | 1 |
| R-26.5 | Document installation, architecture, database, formats, APIs, SDK, AI, security, testing, user guide, troubleshooting, releases | 1-6 |
| R-26.6 | Milestone progress report covering addressed requirements, features, tests, security, limits, remaining work, build status, next milestone, proposals | 1 |
| R-26.7 | Meaningful commits, branches, reviewable changes, semver tags, changelogs; never commit secrets, personal data, weights, build artifacts | 1 |
| R-26.8 | Dependency license/security/maintenance review, pinned versions, lockfiles, documented important dependencies | 1 |
| R-26.9 | Definition of done: implementation, UI, errors, tests, security review, docs, accessibility, platform verification, acceptance criteria | 1 |

## 27. Licensing and distribution

| ID | Requirement | Phase |
|---|---|---|
| R-27.1 | Apache License 2.0; review assets, fonts, icons, maps, dependencies; attribution notices | 1 |
| R-27.2 | GitHub Actions: builds, tests, format/lint, dependency audit, vulnerability checks, static analysis, artifact validation, release packaging | 1+6 |
| R-27.3 | Optimize CI cost; no assumptions about unlimited minutes | 6 |
| R-27.4 | Integrated updater with stable, beta, development channels; user confirms installation | 6 |

## 28. Required documentation

| ID | Requirement | Phase |
|---|---|---|
| R-28.1 | SRS, architecture, ADRs, database/format spec, API/SDK spec, threat model, AI spec, spoiler spec, testing strategy, roadmap, MVP checklist, registry, post-MVP roadmap, progress, installation/user docs, release checklist | 1-6 |
| R-28.2 | Documentation reflects implementation; planned work is not described as existing | 1 |

## 29. Execution and approval

| ID | Requirement | Phase |
|---|---|---|
| R-29.1 | Inspect repository and environment, then requirements/architecture, technology validation, records, plan, Phase 1 | 1 |
| R-29.2 | Owner approval required for stack replacement, feature removal, paid dependencies, licensing change, external processing, security/privacy change, incompatible storage change | 1 |
