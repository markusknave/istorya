import { existsSync, rmSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const targets = [
  "dist",
  "coverage",
  "monocart-report",
  "playwright-report",
  "test-results",
  "target",
  "src-tauri/target",
  "scripts/updater-verify/target",
  "src-tauri/gen/schemas",
  "src-tauri/gen/android/.gradle",
  "src-tauri/gen/android/.kotlin",
  "src-tauri/gen/android/.tauri",
  "src-tauri/gen/android/build",
  "src-tauri/gen/android/app/build",
  "src-tauri/gen/android/buildSrc/.gradle",
  "src-tauri/gen/android/buildSrc/build",
];

for (const relativePath of targets) {
  const path = resolve(root, relativePath);
  if (!path.startsWith(`${root}${sep}`)) {
    throw new Error(`Refusing to clean outside repository: ${relativePath}`);
  }
  if (!existsSync(path)) {
    continue;
  }
  rmSync(path, { recursive: true, force: true });
  console.log(`removed ${relativePath}`);
}
