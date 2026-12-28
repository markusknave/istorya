# Android builds

Istorya uses the same Rust core, SQLite schema, and React interface on Android.
The mobile layout is not a scaled desktop window: the workspace gets a fixed
bottom mode bar, a full-screen manuscript drawer, and a compact app bar.

## Toolchain

- JDK 17
- Android SDK platform `platforms;android-37.0` and build tools 37.0.0
- Android NDK 27.3.13750724
- Rust targets `aarch64-linux-android`, `armv7-linux-androideabi`,
  `i686-linux-android`, and `x86_64-linux-android`

The workstation SDK is installed at `$HOME/.local/android-sdk`.

```sh
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export ANDROID_HOME="$HOME/.local/android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export NDK_HOME="$ANDROID_HOME/ndk/27.3.13750724"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"

rustup target add aarch64-linux-android armv7-linux-androideabi \
  i686-linux-android x86_64-linux-android
```

## Docker emulator

All Android builds and runtime tests use the headless Docker emulator from
[`HQarroum/docker-android`](https://github.com/HQarroum/docker-android), cloned
at `~/projects/docker-android`, with the shared image
`halimqarroum/docker-android:api-33` (Android 13, x86_64).

```sh
android-emulator start
android-emulator wait
adb connect 127.0.0.1:5555
android-emulator status
android-emulator stop
```

The helper is `~/.local/bin/android-emulator`; it uses
`~/projects/docker-android/docker-compose.global.yml`, publishes ADB and the
emulator console on `127.0.0.1`, and omits the unsupported `-partition-size`
flag that the bundled emulator rejects. The first Docker command in a shell created before the user
joined the `docker` group needs `newgrp docker` or a root-run Docker command.

For camera tests, put an image in `~/.cache/android-emulator` and start with:

```sh
ANDROID_EMULATOR_CAMERA_IMAGE=/path/to/camera.jpg android-emulator start
```

The helper copies the image to `/camera/input.jpg` and passes
`-camera-back imagefile:/camera/input.jpg`. On this emulator the imagefile
camera crops and scales heavily; place a pairing QR at roughly `(100, 110)` in a
1280x720 white image, large enough for the payload modules to stay readable. The
short-QR test proves scanner decoding, and the full 874-byte pairing payload
decodes when placed in that left-of-center crop.

For UI automation, a debug WebView exposes its developer socket:

```sh
PID=$(adb -s 127.0.0.1:5555 shell pidof io.istorya.app | tr -d '\r')
adb forward tcp:9222 localabstract:webview_devtools_remote_$PID
curl -s http://127.0.0.1:9222/json/list
```

Use CDP `Runtime.evaluate` to drive the interface and read state rather than
relying only on screen coordinates; the emulator's touch injection can be
intermittent while a camera preview is active.

The generated project is committed in `src-tauri/gen/android`. Its build output,
Gradle caches, generated Tauri Gradle files, JNI libraries, and local keystore
properties are ignored.

`src-tauri/gen/android/app/build.gradle.kts` sets the Rust build task working
directory to the repository root so the root `pnpm` package can resolve the
Tauri CLI. It also declares `com.google.mlkit:barcode-scanning:17.3.0`; after
rerunning `pnpm android:init`, keep that dependency so the QR scanner ships the
bundled barcode model instead of downloading it through Play Services at runtime.
Keep the `ComponentRegistrar` constructor rule in
`src-tauri/gen/android/app/proguard-rules.pro` as well. R8 otherwise strips the
no-arg constructors of ML Kit's manifest registrars, which makes release builds
crash when the scanner analyzes its first camera frame.

## Commands

```sh
pnpm android:init          # regenerate src-tauri/gen/android after a Tauri upgrade
pnpm android:dev           # run on a connected device or emulator
pnpm android:build:debug   # installable debug APK
pnpm android:build         # release APKs
```

Artifacts:

```
src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk
```

Use `pnpm tauri android build --apk --split-per-abi` for smaller per-ABI APKs.
The split release output is under `apk/<abi>/release/`, for example
`apk/arm64/release/app-arm64-release-unsigned.apk` (about 19 MB). The universal
release APK is about 64 MB because it carries all four ABIs; the debug APK is
larger because it keeps debug symbols. The `--target aarch64` flag builds only
64-bit ARM.

Local install checks are copied to `artifacts/android/` (ignored by git) with a
`SHA256SUMS` file. Those APKs use the Android debug certificate for signing and
are for testing only. Publishable builds require the release keystore.

## Signing

Gradle produces an unsigned release APK until a keystore is configured. Create
`src-tauri/gen/android/keystore.properties` (ignored by git) and configure a
release signing config in `app/build.gradle.kts`, or sign the unsigned APK with
`apksigner` outside the repository. Keep the release keystore out of version
control and in the release owner's secret storage.

## Data and behaviour

- Settings live in the app config directory
  (`/data/user/0/io.istorya.app/files/...` on Android).
- Projects live under the app data directory in `projects/`. The first Android
  launch replaces the desktop default project root with that app-private folder.
- No storage permission is requested. Project portability uses the in-app
  portable package export instead of arbitrary filesystem paths.
- The app targets Android 37 with a minimum of Android 7.0 (API 24).
- The manifest keeps the Tauri `INTERNET` permission for local pairing, local AI
  runtimes, and loopback host access. Device sync only contacts the paired host
  over TLS; AI calls stay limited to runtimes the author configured.
- Pairing uses the camera through `tauri-plugin-barcode-scanner`; the paste
  fallback works when camera permission is denied. The app depends on the bundled
  `com.google.mlkit:barcode-scanning:17.3.0` model so scanning works offline
  without a Play Services model download. The JS call passes every non-QR barcode
  format because the plugin turns a QR-only request into format `0`, which ML Kit
  rejects. A custom transparent scanner overlay keeps the camera visible, offers
  Cancel, and avoids relying on the plugin's opaque WebView. The frontend also
  polyfills `Promise.withResolvers` for older Android WebViews.

## Device sync

1. On desktop, open Settings and start pairing. All desktop projects are shared
   by default; the editable host address field lets you override the automatic
   Wi-Fi or Ethernet choice.
2. On Android, open Settings, scan the QR code, or paste the pairing link.
   Istorya downloads every desktop project and publishes local Android projects
   to the desktop immediately.
3. Edits sync automatically at launch, when focus or connectivity returns, when
   a project closes, and every five minutes. Use Sync now for a manual pass.

The desktop picks a port and reads the project folder when it starts. Restart
Istorya after changing the projects folder so the host rescans it. A host
firewall must allow the port shown in the pairing panel. A project that changed
on both sides leaves the incoming project bundle as a timestamped conflict
project; the local project is not overwritten.

## Device verification

On 2026-12-26 the headless Docker Android 13 (API 33) x86_64 emulator ran with
KVM against the desktop release build. Verified:

- Fresh install, onboarding, app-private project root at
  `/data/user/0/io.istorya.app/projects`, project creation, and library listing.
- Rich/manuscript editing, explicit save, wiki character creation, map, graph,
  and reader tabs, and the reader-visible character sidebar.
- QR camera pairing using the bundled ML Kit model and a virtual imagefile
  camera: permission flow, scanner overlay, Cancel, QR decode of the real host
  payload, pairing, and the remote project list.
- Project download, Android edit, push to desktop, desktop edit, pull back after
  closing the open project, two-sided edit conflict creation, conflict review,
  desktop-text resolution, removal of the conflict copy, and hidden conflict
  copies in the library.
- Repeated sync with an unresolved conflict reuses the existing marked conflict
  copy instead of creating duplicates; resolving a conflict updates the sync
  baseline so the next pass pushes the resolution rather than conflicting again.
- Settings and project content live under the app-private data directory; the
  camera permission and scanner work without a Play Services barcode download.

- The activity applies system bar and display cutout insets to the WebView content,
  because Android WebView reports cutouts but not navigation bar insets through
  `env(safe-area-inset-*)`. The bottom mode bar sits above the system navigation bar.

On 2026-12-28 the headless Docker Android 13 (API 33) x86_64 emulator ran as a
1600 x 2560 tablet at 240 dpi:

- Completed onboarding through injected touch events, created a project, and
  selected the City map template from the tablet map controls.
- Drew a river feature with three touch points at pressure force `0.9`, finished
  the feature, and confirmed the stored pressure slider reported `90`.
- Verified line features expose a wider selection hit target for touch input.

Physical-tablet touch and stylus checks remain in the manual QA checklist.

## Known limits

- Pairing, download, push, pull, conflict review, and the QR scanner passed the
  Docker Android 13 emulator run. A physical Android device and real camera
  hardware have not run the flow. Conflict review compares chapters and scenes at
  document level; paragraph-level diffing and automatic handling of documents
  added or removed on only one side remain (FI-014).
- Android does not bundle a local model runtime. AI features need a separately
  installed loopback runtime, which Android restricts; the Android release is
  writing, wiki, map, graph, and reader focused for now.
- Both debug and release APKs build on the development workstation. Neither has
  run on a physical device, and neither has been through Play Store review.
  Release packaging requires a production-style keystore outside version
  control.
