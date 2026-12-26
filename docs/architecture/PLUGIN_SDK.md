# Plugin SDK

Status: POST-MVP. The entire plugin platform described here is post-MVP
(R-16.1 through R-16.7). No SDK code, plugin manifest format, registry table,
or sandbox exists in the repository as of 2026-12-26; `plugin_registry` and
`plugin_permissions` remain reserved schema (DATA_FORMAT) and are not part of
schema v17. This document records the approved permission model, security
review inputs, and direction so plugin decisions stay consistent with the
security model. Requirements: R-16.x, R-14.3, R-10.1, R-22.3.

## Principles

1. Plugins inherit the application's security, privacy, isolation, spoiler,
   and AI opt-out rules without exception (R-16.7).
2. A plugin never gets raw SQLite access; it reads and writes through
   permission-checked API calls (R-16.7).
3. Sandboxed execution with no unrestricted OS access (R-16.2).
4. Trust labels on plugins communicate provenance, and are explicitly not
   safety guarantees (R-16.4).
5. Every mitigation in `docs/security/THREAT_MODEL.md` that touches plugins
   (T-15, T-16) requires its validation before the platform is enabled
   (R-22.3).

## API surface by domain (PLANNED, POST-MVP, R-16.6)

Two SDKs are planned: TypeScript for JS plugins and Rust for WASM plugins,
exposing the same domains.

| Domain | Surface (planned) |
|---|---|
| Panels | Register UI panels, mount/unmount hooks, host-provided layout slots |
| Editor | Read selection and document context; apply edits only through the approval flow (R-7.11 applies to plugins) |
| Wiki | Read and write entities, fields, relationships through typed calls with permission checks |
| Graphs | Read graph data, render contributions, add nodes with spoiler filtering applied |
| Maps | Read map and marker data, create markers linked to entities |
| Import/export | Register importers and exporters with format declarations; imports still pass the no-silent-replace rule (R-15.3) |
| AI | Request AI tasks through the same gate; denied wholesale while AI is off (R-14.3) |
| Commands | Register commands in the command palette with enable/disable state |
| Settings | Read and write plugin-scoped settings only |
| Docs and templates | Ship documentation and project templates as part of the package |

Every read in this table passes through the spoiler engine (R-10.1); a plugin
API that returns unfiltered rows would violate R-16.7 and R-10.1.

## Permission model (PLANNED, POST-MVP, R-16.3)

- Granular, project-specific, read and write, per data class (manuscript,
  wiki, graphs, maps, settings, AI).
- Permission kinds: required (install fails without), optional (prompted at
  first use), conditional (granted for a session or a single action).
- The user can inspect granted permissions, restrict them, and revoke them at
  any time; revocation takes effect on the next API call.
- Denied calls return a stable error; they never fall back to a broader
  grant.
- Cross-project access is impossible: grants are scoped to one project
  (R-22.5).

## Sandbox model (PLANNED, POST-MVP, R-16.2)

| Plugin kind | Runtime | Confinement |
|---|---|---|
| Rust plugins | WASM component model instance | No OS access; capabilities granted only through host functions; memory and execution limits |
| JS/TS plugins | Restricted JavaScript runtime | No filesystem, no network, no process, no raw SQL; host-mediated API only |

Shared guarantees: resource limits and hard termination for runaway plugins
(R-16.7), safe mode that starts the application with all plugins disabled
(R-16.7), no direct SQLite file access, no direct file-system paths outside
plugin-scoped storage, and no ambient network egress.

## Versioning (PLANNED, POST-MVP)

- SDK versions follow semantic versioning; each plugin declares the API
  version range it supports.
- The application declares a minimum and maximum supported API version;
  incompatible plugins are reported and disabled, never loaded optimistically
  (R-16.5).
- Compatibility and dependency checks run before enabling an update
  (R-16.5).

## Packaging and signing (PLANNED, POST-MVP)

Package manifest fields come from R-16.4: developer, versions, supported
platforms, permissions, dependencies, license, changelog, repository, and an
integrity hash of the payload. Integrity is verified on install and on every
update. A signing scheme beyond the declared integrity hash is design work
that has not been done; it is deferred with the rest of the platform and needs
its own security review (R-22.3) before distribution exists.

## Lifecycle (PLANNED, POST-MVP)

```
discover -> install -> inspect permissions -> grant -> enable (per project)
   -> run -> restrict/revoke -> update (user-confirmed, backed up) -> disable -> uninstall
```

- Updates are user-controlled with rollback and a backup taken before any
  data-changing update (R-16.5).
- The plugin browser (R-16.1) covers official, community, and locally
  imported plugins; local import is the only path that exists in concept
  today, and none of it is implemented.
- Crash or timeout during a plugin call terminates that plugin, records a
  local diagnostic (R-21.3 rules apply), and returns control to the
  application.

## Safe mode (PLANNED, POST-MVP, R-16.7)

Start with plugins disabled: after a crash, a failed update, or when the user
holds the safe-mode option. Safe mode makes no plugin API available, so the
application behaves as if no plugins were installed. Plugins re-enable
individually after the user confirms.

## AI and spoiler interaction (PLANNED, POST-MVP)

- Plugin AI calls are a gate capability; while AI is `Unset` or `Disabled`
  they return `ai_disabled` like every other AI request (R-14.3, R-16.7).
- Plugin reads are served by the same filtered repository functions as the
  reader UI; the spoiler-leak suite includes the plugin channel (L-12 in
  `docs/architecture/SPOILER_ENGINE.md`, R-10.11, R-25.4).

## Deferred: what is not even designed yet

Everything above is post-MVP. Specifically deferred with no current design:
the plugin browser and distribution channel (R-16.1), the sandbox
implementation and its escape test suite (R-16.2, R-22.3), permission
enforcement plumbing (R-16.3), the manifest and signing scheme (R-16.4),
update, dependency, and rollback machinery (R-16.5), both SDKs and their
documentation and templates (R-16.6), and the registry tables named in
DATA_FORMAT. Phase 5 may stage plugin foundations (R-24.5); the platform
itself stays post-MVP (R-16), and post-MVP work starts only after owner
authorization of features or waves (R-2.7).
