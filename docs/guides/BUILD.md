# Build and test Istorya

Status: Phase 5 work in progress. The Rust workspace, frontend, Playwright
suite, desktop Tauri shell, and Android builds pass on the development
workstation. Android runtime tests run through the headless Docker emulator
documented in [`docs/development/ANDROID.md`](../development/ANDROID.md); a
physical Android device remains a manual release check.

## Prerequisites

| Platform | Requirements |
|---|---|
| Linux desktop | Rust stable, Node 22 or newer, pnpm 10, `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libsoup-3.0-dev`, `librsvg2-dev`, `patchelf` for the shell |
| Windows desktop | Rust stable (MSVC toolchain), Node 22, pnpm 10, WebView2 runtime |
| macOS desktop | Rust stable, Node 22, pnpm 10, Xcode command line tools |
| Android | Rust targets `aarch64-linux-android`, `armv7-linux-androideabi`, `i686-linux-android`, `x86_64-linux-android`; JDK 17; Android SDK 37.0; NDK 27.3.13750724; Docker and the `~/projects/docker-android` headless emulator |

The core crate does not need WebKitGTK. Only `src-tauri` links it.

Android setup, build commands, signing, and data paths are in
[`docs/development/ANDROID.md`](../development/ANDROID.md). The short version:

```sh
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk
export NDK_HOME="$ANDROID_HOME/ndk/27.3.13750724"
pnpm android:build:debug
```

## Workstation setup

This workstation builds the core and Android targets without the system C
compiler; Rust and Zig are installed under the user account. Zig supplies `cc`
for the bundled SQLite build and for linking Rust tests when no system compiler
is installed. The desktop shell additionally needs the Linux WebKitGTK packages
listed below.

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

The Tauri shell is outside the Cargo workspace so core tests do not require
WebKitGTK. On Linux install `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`,
`libsoup-3.0-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`,
`patchelf`, and `libxdo-dev` before linking it.

```sh
cargo check --manifest-path src-tauri/Cargo.toml
pnpm tauri dev
pnpm tauri build --no-bundle
```

Under WSL the release window starts with:

```sh
WEBKIT_DISABLE_DMABUF_RENDERER=1 ./src-tauri/target/release/istorya
```

## Android

The shared core is platform-neutral. Android builds use the SDK, NDK, and
Docker emulator described in [`docs/development/ANDROID.md`](../development/ANDROID.md).
The emulator is the headless Docker Android image from
[`HQarroum/docker-android`](https://github.com/HQarroum/docker-android) at
`~/projects/docker-android`, started with `android-emulator start` and reached at
`127.0.0.1:5555`. Build the emulator test APK with:

```sh
pnpm tauri android build --apk --debug --target x86_64 --ci
adb connect 127.0.0.1:5555
adb -s 127.0.0.1:5555 install -r \
  src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```

Release APKs build with `pnpm tauri android build --apk --ci`; signing and
artifact details are in the Android guide.

## Formatting and linting

```sh
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
```
