# Threat model

Status: Phase 1 baseline, written 2026-11-29. This document covers the Phase 1
surface and names threats from later phases so they are tracked from the start.
Every section carries a status label. Requirements: R-22.1 through R-22.6,
R-22.x adjacent controls in R-21.3 and R-10.x, plus R-1.1 and R-1.4.

## Method

Threats are derived per trust boundary using STRIDE. For each threat this
document records the mitigation, the phase that implements it, and a validation
method. A mitigation without a validation method is incomplete. Validation
methods are concrete: tests under `crates/istorya-core/tests/`, the Playwright
suite under `e2e/`, manual review steps, or the CI workflow in
`.github/workflows/ci.yml` (R-27.2).

## Assets

| Asset | Location | Notes |
|---|---|---|
| Manuscript prose | Markdown files under the project folder (`manuscript/`) | Highest-value asset. Plain text by design so ordinary editors can read it (R-6.1, R-6.9). Phase 1 does not encrypt project files; optional project encryption is Phase 5 (R-17.3). |
| Wiki and structured data | `istorya.db`, one database per project (R-6.2, R-6.5) | Schema v1 exists; wiki content arrives in Phase 2. Will hold spoiler-sensitive fields. |
| Binary assets | `assets/` (images, maps, attachments) | R-6.3. |
| Credentials | None in Phase 1 | Phase 5 adds sync pairing tokens and device identities in app-private settings, plus an Argon2 app-lock hash in app-private `app-lock.json`; optional project passwords remain open (R-17.1, R-17.3). |
| AI model weights | User-installed locations | Never bundled or downloaded by the app (R-14.1, R-3.5). Model registry and compatibility data are planned Phase 3 (R-14.6). |
| Settings and AI consent record | Local application settings via the core `settings` module | One profile per installation (R-4.1); consent state is read only through the core gate. |
| Snapshots, recovery journal, backups | `.istorya/versions/`, `.istorya/recovery/`, `.istorya/backups/` | R-7.8, R-21.2, R-6.12. |
| Crash diagnostics | `.istorya/logs/` | Reserved directory. Phase 1 writes no report and no log; R-21.3 report UI is planned. |

## Trust boundaries

1. **UI (React, `src/`).** Untrusted input source. The UI never touches the
   file system or SQLite directly; it calls commands (ARCHITECTURE). Anything a
   plugin can later contribute to the UI is untrusted (POST-MVP, R-16.x).
2. **Tauri IPC (`src-tauri/src/lib.rs`).** The only entry point from the
   UI. Commands validate arguments and map failures to stable error codes.
   Window and capability configuration lives in `src-tauri/capabilities/`.
3. **Core (`crates/istorya-core`).** The trusted computing base for every path
   decision, database operation, settings read, and the AI gate. Compromise of
   core defeats the model below.
4. **Project files (user-controlled folder).** Untrusted data. A project
   folder may arrive from another machine, a download, or a third party.
   Manifest, front matter, Markdown bodies, and database contents are treated
   as attacker-controlled input.
5. **Plugins (POST-MVP).** Untrusted code. Design target: WASM for Rust
   plugins, restricted JS/TS runtime, no unrestricted OS access (R-16.2).
6. **LAN sync (IMPLEMENTED PHASE 5).** Network-adjacent attackers, including
   man-in-the-middle on the local network (R-17.1, R-17.3).
7. **Local AI runtimes (PLANNED PHASE 3).** Local endpoints such as Ollama or
   LM Studio, and prompt content derived from manuscript text. External
   processing requires explicit opt-in (R-14.15).

## STRIDE table

Status column: IMPLEMENTED (PHASE 1), PLANNED (PHASE N), POST-MVP.

| ID | Boundary | Threat | STRIDE | Mitigation (status) | Validation |
|---|---|---|---|---|---|
| T-01 | UI to IPC | UI-supplied paths or arguments cause reads/writes outside the project | Tampering | Core owns every path decision and rejects escapes with `unsafe_path`; commands validate arguments and never carry business logic (IMPLEMENTED PHASE 1) | Core tests covering `..`, absolute prefixes, and lookalike prefixes for every path-accepting command; review of each new command |
| T-02 | Project files | Manifest `paths` entries or front matter reference locations outside the project | Tampering | Project-relative paths only, normalised and checked against the canonical root; `..` forbidden in the manifest (IMPLEMENTED PHASE 1, DATA_FORMAT) | Fixture project with a `..` manifest path must fail with `unsafe_path` |
| T-03 | Project files | Symlink inside the project points outside the root; writes follow it | Tampering, information disclosure | Symlinks that resolve outside the root are rejected; temp file for atomic writes is created in the target directory (IMPLEMENTED PHASE 1, DATA_FORMAT) | Test that plants a symlink escaping the root and asserts `unsafe_path` on read and write; path traversal, absolute-path, and symlink attempts all covered by AC-22.2 |
| T-04 | Core to SQLite | SQL injection through search, filter, or sort input | Tampering | Parameterised queries through rusqlite prepared statements; no string-built SQL; identifiers come from fixed allowlists (IMPLEMENTED PHASE 1) | Code review of every query; tests that feed quotes and semicolons through every DB-touching input path; future FTS queries reviewed when Phase 2 search lands |
| T-05 | Project files | Malformed or hostile manifest and front matter (huge titles, wrong types, unknown `format_version`) | Elevation of privilege, DoS | Closed parsing rules: `format` must equal `istorya-project`, title capped at 200 characters, front matter keys typed; a higher `format_version` fails with `unsupported_format_version` and the app never rewrites a newer project (IMPLEMENTED PHASE 1) | Fixture tests with malformed manifest and front matter; downgrade-refusal test |
| T-06 | Core to SQLite | Application opens a database newer than its schema | Tampering, data loss | Refuse to open when `PRAGMA user_version` exceeds the app schema version (IMPLEMENTED PHASE 1, DATA_FORMAT) | Test seeded with a higher `user_version` must return `db` with an explanation |
| T-07 | Core to SQLite | Migration corrupts or destroys data | Repudiation, DoS | `VACUUM INTO .istorya/backups/<timestamp>.db` before migrating, one transaction per migration, `PRAGMA integrity_check` afterwards (IMPLEMENTED PHASE 1, R-6.12, R-6.13) | Migration test on a populated fixture database; corruption handling tests (PLANNED PHASE 5, R-25.8) |
| T-08 | Project files | Recovery journal left behind exposes unsaved text, or stale journal restores over newer content | Information disclosure, Tampering | Journal stored inside the project under `.istorya/recovery/`, deleted on successful save, offered only when `baseHash` differs from the saved file (IMPLEMENTED PHASE 1) | Recovery tests: save clears the entry; divergent hash produces a restore offer |
| T-09 | Project files | Third party supplies a project folder that damages the app or other projects | Tampering, Information disclosure | Path containment on all project reads and writes, per-project database (R-6.5, R-22.5), no code execution from project content (IMPLEMENTED PHASE 1) | Hostile fixture project run through open, load, and save flows |
| T-10 | Import | Zip or import bomb: huge uncompressed size, huge entry count, absolute or `..` entries | DoS, Tampering | Caps on entry count, declared and actual copied bytes, and compression ratio; extraction through path containment; symlinks are skipped in project walks and exports (IMPLEMENTED PHASE 5, R-15.1, R-15.3) | Portable package tests cover path containment, encryption failures, symlink exclusion, and archive limits |
| T-11 | LAN sync | Man-in-the-middle on the local network | Tampering, Information disclosure | Authenticated TLS endpoint; QR pairing carries host, port, CA certificate, its SHA-256 fingerprint, and a one-time expiring token; the client recomputes and compares the fingerprint; revocable per-device tokens; per-request bearer auth; request archives stream to temp files with a 512 MiB cap without buffering in memory (IMPLEMENTED PHASE 5, R-17.1, R-17.3) | Integration test rejects a mismatched fingerprint, pairs, downloads, pushes, pulls, and preserves conflicts; an Android 30 emulator repeated pairing, download, push, pull, and conflict checks over TLS against the host |
| T-12 | LAN sync | Pairing tokens or device credentials stored in plaintext | Information disclosure | Device tokens and the host CA live in app-private settings, never in project folders; settings, the host device store, and the CA private key are written mode 0600 on Unix; locked settings reads redact sync credentials; Android backup is disabled. OS keystore/keychain storage remains deferred (FI-013). (IMPLEMENTED PHASE 5, R-17.3, partially) | The settings save path sets mode 0600; host CA key creation and load set 0600; focused security review; Android manifest disables backup |
| T-13 | AI runtimes | Prompt injection hidden in manuscript or wiki text steers model output | Elevation of privilege | Document text is data only; prompts delimit content; model output never executes actions; AI never modifies the manuscript without explicit approval (R-7.11); findings go to the Findings Center for human decisions (R-14.13); spoiler filtering runs before context assembly (R-10.8) (PLANNED PHASE 3) | Adversarial fixtures in the AI evaluation plan (R-14.16); opt-out suite confirms no requests at all when disabled (R-25.5) |
| T-14 | AI runtimes | A local runtime endpoint is an unrelated process on the machine | Tampering | Explicit user registration and loopback-only endpoint validation; no control characters in endpoints; bounded HTTP response reads for model listing and inference; external processing off by default (IMPLEMENTED PHASE 3, R-14.6, R-14.15) | Adapter tests with stub endpoints including invalid endpoint rejection; response size caps and security review |
| T-15 | Plugins | Sandbox escape gives plugin OS or raw database access | Elevation of privilege | WASM sandbox for Rust plugins, restricted JS/TS runtime, no raw SQLite, resource limits, termination, safe mode (POST-MVP, R-16.2, R-16.7) | Sandbox escape test suite and a dedicated security review required before plugins are enabled (R-22.3) |
| T-16 | Plugins | Plugin escalates its project permissions after install | Elevation of privilege | Granular per-project read/write permissions; inspect, restrict, revoke; permissions checked on every call (POST-MVP, R-16.3) | Permission tests per call site; trust labels documented as non-guarantees (R-16.4) |
| T-17 | All layers | Telemetry or silent exfiltration | Information disclosure | No telemetry code paths, no automatic upload, no external transfer without authorization; crash reports stay local and are submitted manually (IMPLEMENTED PHASE 1 as design constraint, R-1.1, R-22.4, R-21.3) | Core workflows must complete with no network access (AC-22.1); dependency review for hidden telemetry (R-26.8); static analysis and egress checks in CI (PLANNED, R-27.2) |
| T-18 | Dependencies | Compromised or malicious dependency | Tampering, Elevation of privilege | Pinned versions and lockfiles, license and security review of dependencies, avoid unnecessary dependencies (IMPLEMENTED PHASE 1 as process, R-3.8, R-26.8) | Dependency and tooling audit before every release (R-22.6, R-25.10); audit report lists every dependency with version and license (AC-22.4); audit step in CI (PLANNED, R-27.2) |
| T-19 | Diagnostics | Crash report or log content leaks manuscript text when pasted into an issue | Information disclosure | Logs written only under `.istorya/logs/`; report is copyable and the user submits it manually after review (IMPLEMENTED PHASE 1, R-21.3) | Review of log content in tests; no upload path exists in the Phase 1 tree |
| T-20 | Spoiler boundary | Reader-facing surface receives unrevealed rows, directly or via counts, caches, or exports | Information disclosure | The spoiler engine filters inside the core before any reader-facing path; reader components never receive restricted rows; existence of unrevealed entities is hidden by default (PLANNED PHASE 3, R-10.1, R-10.8, R-10.9, R-22.5) | Dedicated spoiler-leak suite; a confirmed leak blocks release (PLANNED PHASE 3, R-10.11, R-25.4, R-25.10) |
| T-21 | Core | Data leaks between two open projects | Information disclosure | One database per project, path containment, per-project AI index isolation (IMPLEMENTED PHASE 1 for storage; PLANNED PHASE 3 for the AI index, R-6.5, R-14.10, R-22.5) | Tests that create two projects and assert no shared rows or files (AC-22.3) |
| T-22 | Core | Background work stalls the editor (local denial of service) | Denial of service | Background work never blocks writing; low-resource mode reduces concurrent jobs; busy timeout on SQLite (IMPLEMENTED PHASE 1, R-5.3, R-5.6) | Performance measurement in Phase 6 (R-25.6); autosave timing tests |
| T-23 | Desktop updater | Malicious update manifest, tampered installer, or forced downgrade | Tampering, Elevation of privilege | Channel manifests live in GitHub Releases over HTTPS; `tauri-plugin-updater` verifies minisign signatures, `requireSignedVersion` rejects mismatched signed versions, checks accept only newer versions, installation uses a single-use token bound to the persisted channel and checked version, and no background install path exists (IMPLEMENTED PHASE 6, R-27.4) | Core channel and manifest URL tests; Playwright channel, confirmation, decline, and persistence tests; release publish job verifies every platform signature and version and refuses channel downgrades with `scripts/updater-verify`; focused security review completed with no critical/high findings; manual tagged-release update/decline check pending |
| T-24 | App lock boundary | Webview code accesses project, settings, sync client, or updater IPC while the window is locked | Elevation of privilege, Information disclosure | Backend `AppState` starts locked when app lock is configured; project helpers and project, settings mutation, portable import, backup key reveal, sync client, sync host control, and updater commands reject calls while locked; locked settings reads redact sync credentials; unlock clears lock only after Argon2 verification and throttles five failed attempts for 30 seconds; background and 15-minute idle lock re-arm automatically; Android backup is disabled (IMPLEMENTED PHASE 6) | App-lock Playwright flow; focused security review and command guard review; the LAN sync host process remains available to already-paired devices while the local window is locked |

## Spoiler boundary as a security boundary

PRODUCT states that spoiler protection is a security boundary. This model
treats it as a confidentiality boundary with the same rigor as credentials:

- Enforcement lives in the core. The UI is never trusted to hide rows it was
  given (R-10.9).
- One central engine governs every read, display, search, export, AI, plugin,
  and cache path (R-10.1). A new surface that bypasses the engine is a security
  defect, and its introduction requires the security review in R-22.3.
- A confirmed leak blocks release (R-10.11, R-25.10).
- Phase 1 implements no filtering. It reserves the `canon_branches`,
  `reader_profiles`, and `progression` tables and records the design in
  `docs/architecture/SPOILER_ENGINE.md` (PLANNED PHASE 3).

## Security review schedule

Grounded in R-22.3, R-22.4, R-22.6, and R-25.10:

1. **Every significant change:** security-focused review as part of PR review
   before merge (R-22.3).
2. **Architecture changes:** security review alongside the ADR (R-22.3,
   R-26.3).
3. **Sensitive areas:** changes to authentication, sync, the plugin sandbox,
   AI paths, and file system code always get a dedicated security review
   (R-22.3).
4. **Third-party skills and tooling:** reviewed before installation for
   malicious instructions, scripts, obfuscation, credential theft, and
   exfiltration (R-22.2).
5. **Before every release:** dependency and tooling audit (R-22.6), no
   unresolved critical or high findings, migrations and backups validated,
   spoiler suite green (R-25.10).
6. **Standing rules checked at each review (R-22.4):** no external transfer
   without authorization, no telemetry, no automatic crash uploads, no
   unrestricted plugin or AI access.

## External resources (R-22.1): unevaluated

R-22.1 names three external resources for evaluation: Skill Security Reviewer,
Cloudflare Security Audit, and a CodeRabbit-style review tool. As of
2026-11-29 none of the three has been evaluated, installed, pinned, or
configured in this repository or on this workstation. Their availability and
behavior are unknown here. R-22.1 requires that someone verifies availability
and pins reviewed versions before any workflow depends on them; until that
happens, treat each as unevaluated and do not rely on it for any of the
mitigations above.

## Assumptions and out of scope

- Operating system integrity, disk encryption, and physical access to the
  machine are out of scope.
- The project owner is trusted with their own project folder; the model
  protects against hostile project content and hostile network peers.
- Writing, wiki, maps, and graphs make no network requests. LAN sync is local
  and TLS-authenticated; external AI processing remains opt-in and carries its
  own review. No telemetry or automatic upload exists.
- Post-MVP collaboration (R-19.x) is outside this model until it is designed.
- Portable transfer packages and full backups are user-selected archives: import
  enforces path containment, entry count, actual copied byte and compression
  ratio caps, and project manifest validation; optional password protection uses
  ZIP AES-256, while wrong or missing passwords fail without opening the
  imported project.
- Scheduled automatic backups can be encrypted with a random per-installation
  key stored beside app settings with owner-only permissions; revealing the key
  in the workspace is an explicit user action, and losing the key makes those
  backups unreadable.
