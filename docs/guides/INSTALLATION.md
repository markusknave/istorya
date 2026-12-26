# Installation

 Status: pre-release setup guide. This guide covers building the open-source
 project from source. End-user desktop installers are produced by
 `.github/workflows/release.yml` and published through GitHub Releases (R-1.3,
 R-27.2); no tagged release has been published yet. In Settings, Updates checks
 the stable, beta, or development channel and asks before installing.
 Requirements: R-3.1, R-3.2, R-3.3, R-26.5, R-27.4.

## What you need

| Tool | Purpose | Notes |
|---|---|---|
| Rust (stable, via rustup) | Core library and Tauri shell | Workspace requires Rust 1.85 or newer (`rust-version` in `Cargo.toml`); this workstation runs 1.100.1 |
| C toolchain | Compiling bundled SQLite | On this workstation, Zig fills this role (see below) |
| Node.js 22+ and pnpm | Frontend dependencies and Playwright | Vite 7 requires Node 20.19+ or 22.12+; use Node 22 |
| Git | Version control and releases | |
| Tauri 2 system prerequisites | Linking `src-tauri` | Linux, Windows, or macOS; not installable on this workstation (see below) |

## Prerequisites per developer platform

### Linux

- The Tauri 2 set: `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`,
  `libsoup-3.0-dev` plus a working C toolchain and standard build tools.
  These are distribution packages and require root on a normal machine.
- Rust through rustup, Node 18.12+ with pnpm.

### Windows

- Rust installed with the rustup MSVC toolchain (default), which brings the
  MSVC linker; install Visual Studio Build Tools with the C++ workload if
  rustup does not provide them.
- WebView2 runtime (preinstalled on current Windows versions; the Tauri
  installer fetches it if missing).
- Node 18.12+ with pnpm.

### macOS

- Xcode Command Line Tools (`xcode-select --install`) for the Apple linker
  and headers.
- Rust through rustup (default host toolchain), Node 18.12+ with pnpm.

## This workstation (WSL2, no root)

The machine that develops this repository has no root access, no system C
compiler, and no WebKitGTK development libraries (ARCHITECTURE). Everything,
including JDK 17, Android SDK 37, and NDK 27.3 for packaging, is installed under
the user account.

### Rust via rustup

rustup is installed under the account with the minimal profile; the default
toolchain is `stable-x86_64-unknown-linux-gnu` (`.rustup/settings.toml`). To
reproduce on a fresh account, use the standard rustup installer from
https://rustup.rs. Binaries land in `$HOME/.cargo/bin`: `cargo`, `rustc`,
`rustfmt`, `clippy-driver`, `rust-analyzer`.

### Zig as the C compiler and linker

Zig 0.14.1 lives at `$HOME/.local/zig/zig` (official binaries from
https://ziglang.org/download/, extracted under `$HOME/.local`). Two wrappers
in `$HOME/.local/bin` expose it to Rust:

- `cc`: runs `zig cc` and rewrites the `x86_64-unknown-linux-gnu` target
  triple rustc emits to the `x86_64-linux-gnu` form Zig accepts. This is the
  script the Rust build picks up, because `cc` on PATH is what rustc invokes
  as the system linker and what the `cc` crate invokes for bundled C code.
- `c++`: delegates to `zig c++`.

Do not bypass the wrappers with a bare `zig` on PATH; rustc passes target
triples that stock Zig 0.14.1 rejects.

### pnpm

pnpm, npm, and node are shims in `$HOME/.local/bin`. The pnpm shim executes
the bundled `dist/pnpm.cjs` under node and exits with an error if node is
older than 18.12.

### PATH

In a bare shell neither toolchain directory is guaranteed on PATH. Export:

```sh
export PATH="$HOME/.cargo/bin:$HOME/.local/bin:$PATH"
```

Verify:

```sh
rustc --version     # 1.100.1 on this workstation
cargo --version
zig version         # 0.14.1 from $HOME/.local/zig
node --version      # must be 18.12 or newer for pnpm
pnpm --version
```

## Why the Tauri shell does not link on this workstation

`src-tauri` targets Tauri 2. Linking a Tauri binary needs the WebKitGTK,
GTK, and libsoup 3 development packages. Those are system packages that
require root to install, and this account has none. Zig can compile and
link C code, and it does for bundled SQLite in `crates/istorya-core`, but it
cannot provide GUI system libraries that were never installed. Consequences
(ARCHITECTURE):

- `crates/istorya-core` builds and its tests run here.
- `src-tauri` is authored against the Tauri 2 interface and fails at link
  time here; this is an environment limit, not a code defect.
- Interface behavior without the shell is exercised through
  `src/platform/browserAdapter.ts` (IndexedDB-backed; it is a test adapter
  and claims no disk access).

## CI path (PLANNED, R-27.2)

No workflow files exist under `.github/` as of 2026-11-29. The planned CI
installs `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libsoup-3.0-dev`, and the
Rust toolchain, then builds the shell, runs `cargo fmt --check`, clippy, the
Rust test suite, the Playwright suite, dependency audits, and artifact
validation (ARCHITECTURE, R-27.2). Until those workflows land, shell builds
happen on a developer machine that has the Tauri prerequisites.

## Build commands

```sh
export PATH="$HOME/.cargo/bin:$HOME/.local/bin:$PATH"

cargo build --workspace            # debug build of the workspace
cargo build -p istorya-core --release
cargo build -p istorya-core        # the only crate that links on this workstation
```

`Cargo.toml` is a workspace whose only current member is `crates/istorya-core`.
The Tauri project directory is `src-tauri/`.

Frontend:

```sh
pnpm install                        # installs dependencies from the package manifest
```

The frontend builds with Vite (ARCHITECTURE). Script names live in
`package.json`; run them with `pnpm run <name>`. As of 2026-11-29 the package
manifest is part of the in-progress Phase 1 tree, so this document does not
quote script names it has not seen.

## Test commands

```sh
cargo test --workspace              # Rust unit and integration tests
cargo test -p istorya-core
cargo fmt --check
cargo clippy --workspace --all-targets

pnpm exec playwright test           # end-to-end suite, e2e/
```

Details, environment limits, and suite scopes are in
`docs/testing/TESTING_STRATEGY.md`.

## Android build

Android is the second target (R-1.2). The project builds a universal debug APK
with JDK 17, Android SDK 37, NDK 27.3.13750724, and the four Rust Android
targets. The generated project lives in `src-tauri/gen/android`.

```sh
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk
export NDK_HOME="$ANDROID_HOME/ndk/27.3.13750724"
rustup target add aarch64-linux-android armv7-linux-androideabi   i686-linux-android x86_64-linux-android
pnpm android:build:debug
```

The APK is written under
`src-tauri/gen/android/app/build/outputs/apk/universal/debug/`. Release builds
are unsigned until the release owner configures a keystore. Setup, signing,
storage paths, and known limits are in
[`docs/development/ANDROID.md`](../development/ANDROID.md). No physical device
or emulator has run the APK.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `cargo: command not found` | `~/.cargo/bin` missing from PATH | The PATH export above |
| `cc: not found` or triple parse errors from `zig` | Bypassed the wrapper, or `~/.local/bin` missing from PATH | Use the PATH export; never call `zig cc` directly |
| Link errors mentioning `webkit2gtk`, `gtk-3`, or `libsoup` | Building `src-tauri` without system prerequisites | Expected on this workstation; build `crates/istorya-core`, or use a machine with the Linux packages / CI |
| pnpm exits citing Node version | Node older than 18.12 | Upgrade Node |
| Playwright cannot find a browser | Browser binaries are downloaded by Playwright on first use and were never fetched | Run the browser install step from the package manifest before the suite |
