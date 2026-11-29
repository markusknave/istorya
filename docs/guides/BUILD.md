# Build and test Istorya

Status: Phase 1. The Rust core builds and tests on the development workstation.
The Tauri shell is authored and checked in CI; this workstation lacks the
WebKitGTK development libraries and root access, so the shell cannot link here.
Android is not verified because the Android SDK, NDK, and JDK are absent.

## Prerequisites

| Platform | Requirements |
|---|---|
| Linux desktop | Rust stable, Node 22 or newer, pnpm 10, `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libsoup-3.0-dev`, `librsvg2-dev`, `patchelf` for the shell |
| Windows desktop | Rust stable (MSVC toolchain), Node 22, pnpm 10, WebView2 runtime |
| macOS desktop | Rust stable, Node 22, pnpm 10, Xcode command line tools |
| Android | Rust targets `aarch64-linux-android` and `armv7-linux-androideabi`, Android SDK, NDK, JDK 17 |

The core crate does not need WebKitGTK. Only `src-tauri` links it.

## Workstation without root

This repository was created in an environment with no root access and no system C
compiler. Rust and Zig were installed under the user account. Zig supplies `cc`
for the bundled SQLite build and for linking Rust tests.

```sh
# Rust
curl https://sh.rustup.rs -sSf | sh -s -- -y --profile minimal
export PATH="$HOME/.cargo/bin:$PATH"

# Zig 0.14.1, used as the C compiler and linker
mkdir -p ~/.local
curl -L https://ziglang.org/download/0.14.1/zig-x86_64-linux-0.14.1.tar.xz \
  | tar -xJ -C ~/.local
mv ~/.local/zig-x86_64-linux-0.14.1 ~/.local/zig

# Wrapper because rustc emits x86_64-unknown-linux-gnu and zig wants x86_64-linux-gnu
cat > ~/.local/bin/cc <<'EOF'
#!/bin/sh
set -eu
zig_dir="$HOME/.local/zig"
[ "$#" -eq 0 ] && exec "$zig_dir/zig" cc
set -- $(printf '%s\n' "$@" | sed -e 's/^--target=x86_64-unknown-linux-gnu$/--target=x86_64-linux-gnu/' -e 's/^x86_64-unknown-linux-gnu$/x86_64-linux-gnu/')
exec "$zig_dir/zig" cc "$@"
EOF
chmod +x ~/.local/bin/cc
export PATH="$HOME/.local/bin:$PATH"
```

Then:

```sh
cargo test -p istorya-core
pnpm install
pnpm typecheck
pnpm build
```

## Run the interface in a browser

```sh
pnpm dev
```

The browser preview uses a localStorage adapter in `src/platform/browserAdapter.ts`.
It exists for interface development and Playwright. The desktop build calls the
Rust core through Tauri commands. Projects created in the browser preview are not
written to disk.

## End-to-end tests

```sh
pnpm exec playwright install chromium
pnpm test:e2e
```

On this workstation Chromium needs four shared libraries that are not installed
system-wide. They were fetched without root and placed under
`~/.local/chromium-deps`; run tests with:

```sh
LD_LIBRARY_PATH="$HOME/.local/chromium-deps/usr/lib/x86_64-linux-gnu" pnpm test:e2e
```

CI installs them with `playwright install --with-deps`.

## Desktop shell

```sh
cargo check --manifest-path src-tauri/Cargo.toml
cargo build --manifest-path src-tauri/Cargo.toml
```

Or with the Tauri CLI once installed:

```sh
pnpm tauri dev
pnpm tauri build
```

The shell is outside the Cargo workspace so core tests do not require WebKitGTK.

## Android

Not verified in this environment. The shared core is platform-neutral. The Tauri
Android project, QR pairing, and the tablet layout are Phase 4 and Phase 5 work.
Documented prerequisites are in `docs/roadmap/DEVELOPMENT_ROADMAP.md`.

## Formatting and linting

```sh
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
```
