# Post-MVP roadmap

Status: proposal. No work in this document is authorized. The project owner must
approve MVP completion, then approve a wave or a specific feature (R-2.7). The
Future Implementation Registry is the authoritative record for each item; this
roadmap only groups entries into an order that respects dependencies.

Last revised: 2026-11-29.

## Sequencing rules

1. Data safety before new surface area. Backup, repair, and migration work lands
   before anything that changes project structure again.
2. A feature ships on desktop only after its data path is tested headless in the
   core. Android work follows a working desktop path.
3. Fields that are prerequisites are built once. A permission, a path check, or
   a spoiler filter is not reimplemented per feature.
4. A wave ends with its registry entries moved to TESTED, not COMPLETED, until
   acceptance criteria and release gates pass.
5. Anything that needs external processing, a paid service, or a change to the
   privacy model stops for owner approval before implementation.

## Wave 1: durability and performance foundations

Goal: make the MVP's data safe under real use and keep large projects fast.

| Order | Registry | Work | Depends on |
|---|---|---|---|
| 1 | FI-018 | Scheduled and event-driven backups with restore | none |
| 2 | FI-019 | Guided repair and recovery workflow | FI-018 |
| 3 | FI-046 | Incremental index, cache, and thumbnail management | none |
| 4 | FI-047 | Large-project virtualization | FI-046 |
| 5 | FI-016 | Portable project packages | none |
| 6 | FI-017 | Archive and retention controls | FI-016 |
| 7 | FI-028 | Wiki field validation engine | MVP wiki fields |
| 8 | FI-029 | Wiki entity and relationship history | MVP version store |
| 9 | FI-033 | Progression impact reports | MVP spoiler engine |
| 10 | FI-032 | Spoiler condition builder | MVP spoiler engine |
| 11 | FI-041 | High contrast and color-blind themes | MVP themes |
| 12 | FI-043 | Shortcut profiles and visual editor | MVP command registry |
| 13 | FI-035 | Spoiler audit report export | MVP spoiler audit |

Exit criteria: a 500-chapter synthetic project meets the performance budget;
backup and repair tests cover corruption and interruption; no wave item changes
the project format without a migration.

## Wave 2: mobile, revision, and sync hardening

Goal: deliver the Android promise and make revision and sync trustworthy.

| Order | Registry | Work | Depends on |
|---|---|---|---|
| 1 | FI-054 | Android CI and device test matrix | Android shell |
| 2 | FI-048 | Stylus, pressure, and palm rejection | FI-054 |
| 3 | FI-049 | Android quick capture | FI-054, sync |
| 4 | FI-013 | Pairing and sync hardening | MVP sync |
| 5 | FI-014 | Sync conflict review UI | MVP conflict model |
| 6 | FI-011 | Encrypted projects at rest | key management |
| 7 | FI-012 | App lock with PIN or biometrics | FI-011 |
| 8 | FI-020 | Scrivener and Word project import | MVP import |
| 9 | FI-050 | Manuscript branching and alternates | MVP versions |
| 10 | FI-052 | Revision mode and snapshot comparison | FI-050 |
| 11 | FI-051 | Project statistics and goal history | MVP index |
| 12 | FI-058 | Reader Mode personal annotations | MVP reader profiles |

Exit criteria: Android phones and tablets pass the documented matrix; a
two-device edit produces a reviewable conflict with both versions retained;
encryption tests include lost passphrase warnings and plaintext recovery journal
coverage.

## Wave 3: collaboration, review, and distribution

Goal: multi-author work and signed updates, without paid hosting.

| Order | Registry | Work | Depends on |
|---|---|---|---|
| 1 | FI-055 | Release signing and updater channels | release pipeline |
| 2 | FI-006 | Real-time collaborative editing | FI-008 identity |
| 3 | FI-007 | Comments and suggested revisions | FI-006 anchors |
| 4 | FI-008 | Roles, invitations, and activity log | sync, identity |
| 5 | FI-057 | Collaboration conflict retention | FI-006 |
| 6 | FI-042 | Screen-reader certification | accessibility audit |
| 7 | FI-039 | Advanced semantic search | AI runtime, FI-046 |
| 8 | FI-040 | AI evaluation harness | AI runtime |
| 9 | FI-034 | Reader AI with spoiler-scoped context | spoiler engine, AI consent |

FI-034 is high risk. It cannot start before the spoiler leak suite covers AI
context assembly and an independent review of the retrieval path.

Exit criteria: collaboration has an encryption and identity review; a leaked
spoiler in Reader AI blocks the release; updates reject invalid signatures.

## Wave 4: extensibility and reach

Goal: let the community extend Istorya and let authors reach other platforms.
This wave is the least authorized and should follow a stable plugin threat model.

| Order | Registry | Work | Depends on |
|---|---|---|---|
| 1 | FI-001 | Plugin runtime and sandbox | security review |
| 2 | FI-002 | Plugin SDK for TypeScript and Rust | FI-001 |
| 3 | FI-004 | Permissions and trust labels | FI-001 |
| 4 | FI-003 | Plugin browser and registry | FI-002, release signing |
| 5 | FI-005 | Updates, rollback, and safe mode | FI-003 |
| 6 | FI-038 | AI plugin workflows | FI-001, FI-004 |
| 7 | FI-021 | Publishing platform adapters | FI-001 |
| 8 | FI-010 | iOS application | platform decision, FI-013 |
| 9 | FI-036 | External AI provider support | owner approval, threat model |
| 10 | FI-037 | AI translation | FI-040 evaluation |
| 11 | FI-044 | Localization and RTL | string extraction |
| 12 | FI-045 | Dyslexia-friendly typography | font licensing review |

Exit criteria: a malicious plugin cannot escape the sandbox or read files without
permission; safe mode works; any external processing feature shows a data-flow
preview and is off by default.

## Cross-wave work

- FI-053 fuzzing and FI-056 performance budgets are continuous quality work and
  should start in Wave 1 without waiting for a wave boundary.
- FI-009 self-hosted collaboration server stays a proposal until the owner
  decides whether remote synchronization is wanted at all.
- FI-022, FI-023, and FI-024 through FI-027 for maps and graphs can enter any wave
  where the map or graph engine is stable. They are not sequential dependencies
  for the core product.

## What this roadmap does not do

- It does not authorize implementation.
- It does not promise dates or releases.
- It does not move MVP requirements out of the MVP. Items absent from the MVP
  checklist are delivered in their phase, not deferred by appearing here.
- It does not replace the registry. If this document and the registry disagree,
  the registry wins and this document is corrected.
