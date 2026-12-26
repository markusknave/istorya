# ADR 0001: Technology stack

Status: Accepted, 2026-11-29.

## Context

Istorya must run offline on Windows, Linux, macOS, and Android, share business
logic across desktop and mobile, and stay maintainable by a small team. The
development directive fixes Rust, Tauri 2, React, TypeScript, SQLite, and
Markdown as the preferred stack. Android capability has to be validated before
the mobile promise is treated as settled.

## Problem

Which application shell and core language give one data model, strong file and
database safety, and a realistic path to a mobile build without a paid service?

## Options considered

**Electron with a Node core.** Mature tooling and a large ecosystem. Rejected
because the runtime is heavy for the target office laptop, process isolation is
weaker by default, and the directive names Tauri.

**Web application with a local server.** Easy interface work, but installation
and file access become a browser problem, offline projects are awkward, and the
"open my folder" workflow loses fidelity.

**Tauri 2 with a Rust core and React interface.** Small installers, a real
system webview, Rust for file and database work, and one shared core crate that a
future Android shell can call. Chosen. Costs: WebView differences across
platforms, a heavier initial build setup, and Rust expertise.

**Native per-platform shells.** Best platform feel, worst maintenance cost for a
small team.

## Decision

- `crates/istorya-core` holds models, storage, SQLite, settings, recovery,
  version history, and the AI consent gate. It has no Tauri dependency.
- `src-tauri` is a thin command layer over the core.
- `src/` is React 19 with TypeScript and Vite.
- SQLite is bundled through `rusqlite` so the schema does not depend on a system
  SQLite version.
- Manuscript text is Markdown on disk.

## Tradeoffs

Bundling SQLite increases binary size and build time. The Rust core slows early
feature work compared with an all-TypeScript prototype. Tauri's Linux builds
require WebKitGTK development packages, which is a real installation cost.

## Consequences

Core logic is testable without a GUI. The Tauri shell is excluded from the Cargo
workspace so core tests do not need WebKitGTK. CI builds the shell on three
desktop operating systems. Android builds a debug APK with Tauri 2, JDK 17, SDK
37, and NDK 27.3. Local sync uses Rust with `tokio`, `axum-server`, `rcgen`, and
`reqwest`, shared by desktop and Android. Physical-device validation of pairing
remains open.

## Future implications

If Tauri cannot meet Android needs, document the gap and compare a native shell
over the same core before changing the stack. Do not fork the data format.
