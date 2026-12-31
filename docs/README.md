# Istorya documentation

Start with the requirement IDs in
[REQUIREMENTS_INDEX](requirements/REQUIREMENTS_INDEX.md). Every other record
cites them.

## Product and requirements

| Document | Purpose |
|---|---|
| [Requirements index](requirements/REQUIREMENTS_INDEX.md) | Stable R-IDs and MVP phase mapping |
| [Software requirements specification](requirements/SOFTWARE_REQUIREMENTS_SPECIFICATION.md) | Testable requirements for all 29 directive sections |
| [Development roadmap](roadmap/DEVELOPMENT_ROADMAP.md) | Six phases, dependencies, exit criteria |
| [MVP acceptance checklist](roadmap/MVP_ACCEPTANCE_CHECKLIST.md) | Owner sign-off list; Phase 2 and one reader export item checked; sign-off pending |
| [Post-MVP roadmap](roadmap/POST_MVP_ROADMAP.md) | Proposed waves; no work authorized |
| [Future Implementation Registry (Markdown)](roadmap/FUTURE_IMPLEMENTATIONS.md) | Human-readable deferred work |
| [Future Implementation Registry (YAML)](roadmap/FUTURE_IMPLEMENTATIONS.yaml) | Canonical machine-readable registry |
| [Progress](development/PROGRESS.md) | What is built, tested, partial, and missing |

## Architecture and specifications

| Document | Purpose |
|---|---|
| [Architecture](architecture/ARCHITECTURE.md) | Layers, modules, boundaries, environment limits |
| [Data format](architecture/DATA_FORMAT.md) | Project folders, manifest, front matter, SQLite schema |
| [ADRs](architecture/adr/) | Accepted technical decisions with tradeoffs |
| [Spoiler engine](architecture/SPOILER_ENGINE.md) | Visibility, conditions, filtering boundary |
| [AI architecture](architecture/AI_ARCHITECTURE.md) | Consent gate, runtime adapters, permissions |
| [Plugin SDK](architecture/PLUGIN_SDK.md) | Sandbox, permissions, API surface (post-MVP) |

## Security and testing

| Document | Purpose |
|---|---|
| [Threat model](security/THREAT_MODEL.md) | Assets, trust boundaries, STRIDE table, validations |
| [Testing strategy](testing/TESTING_STRATEGY.md) | Layers, suites, environment limits, CI gates |
| [Manual QA checklist](testing/MANUAL_QA_CHECKLIST.md) | Physical-device, camera, desktop package, and data-safety checks |
| [Manual test script workbook](testing/Istorya-Manual-Test-Script.xlsx) | Steps, expected results, and status tracking for 1.0.0 manual release tests |
| [Release checklist](development/RELEASE_CHECKLIST.md) | Gates for a release candidate |

## Guides

| Document | Purpose |
|---|---|
| [Build](guides/BUILD.md) | Build and test on each platform, including the no-root Zig path |
| [Installation](guides/INSTALLATION.md) | Developer prerequisites and setup |
| [User guide](guides/USER_GUIDE.md) | Interface, files on disk, sync, conflict review, AI consent, limits |

## Status labels

- **IMPLEMENTED (PHASE 1)**: code exists and the cited checks pass.
- **PLANNED (PHASE N)**: approved work that does not exist yet.
- **POST-MVP**: outside the approved initial release.
- Registry status values follow R-2.3 and are defined in
  [FUTURE_IMPLEMENTATIONS.yaml](roadmap/FUTURE_IMPLEMENTATIONS.yaml).
