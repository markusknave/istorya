#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

find_tool() {
  local name="$1"
  if command -v "$name" >/dev/null 2>&1; then
    command -v "$name"
    return 0
  fi
  local android_home="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/.local/android-sdk}}"
  local candidate
  candidate="$(find "$android_home/build-tools" -maxdepth 2 -type f -name "$name" 2>/dev/null | sort -V | tail -1 || true)"
  if [[ -n "$candidate" && -x "$candidate" ]]; then
    printf '%s\n' "$candidate"
    return 0
  fi
  return 1
}

APKSIGNER="$(find_tool apksigner || true)"
if [[ -z "$APKSIGNER" ]]; then
  echo "apksigner not found; set ANDROID_HOME or add Android build-tools to PATH." >&2
  exit 1
fi

UNIVERSAL="artifacts/android/istorya-0.1.0-android-universal-test-signed.apk"
ARM64="artifacts/android/istorya-0.1.0-android-arm64-test-signed.apk"

for apk in "$UNIVERSAL" "$ARM64"; do
  if [[ ! -s "$apk" ]]; then
    echo "Missing APK: $apk" >&2
    exit 1
  fi
done

sha256sum -c artifacts/android/SHA256SUMS

"$APKSIGNER" verify --verbose "$UNIVERSAL" >/dev/null
"$APKSIGNER" verify --verbose "$ARM64" >/dev/null
echo "APK signatures verified."

UNIVERSAL_ENTRIES="$(unzip -Z1 "$UNIVERSAL")"
for abi in arm64-v8a armeabi-v7a x86 x86_64; do
  if ! grep -qx "lib/$abi/libistorya_lib.so" <<<"$UNIVERSAL_ENTRIES"; then
    echo "Universal APK is missing $abi." >&2
    exit 1
  fi
done
echo "Universal APK contains all four ABIs."

ARM64_ENTRIES="$(unzip -Z1 "$ARM64")"
if ! grep -qx "lib/arm64-v8a/libistorya_lib.so" <<<"$ARM64_ENTRIES"; then
  echo "ARM64 APK is missing arm64-v8a." >&2
  exit 1
fi
for abi in armeabi-v7a x86 x86_64; do
  if grep -qx "lib/$abi/libistorya_lib.so" <<<"$ARM64_ENTRIES"; then
    echo "ARM64 APK unexpectedly contains $abi." >&2
    exit 1
  fi
done
echo "ARM64 APK contains only arm64-v8a."

WINDOWS_EXE="${1:-src-tauri/target/x86_64-pc-windows-msvc/release/istorya.exe}"
if [[ -s "$WINDOWS_EXE" ]]; then
  if command -v file >/dev/null 2>&1; then
    file "$WINDOWS_EXE" | grep -q "PE32+" || {
      echo "Windows artifact is not a PE32+ executable: $WINDOWS_EXE" >&2
      exit 1
    }
  fi
  echo "Windows executable present: $WINDOWS_EXE"
else
  echo "Windows executable not built; skipping Windows artifact check."
fi

echo "Release artifacts validated."
