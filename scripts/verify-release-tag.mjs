import { readFileSync } from 'node:fs';

const tag = process.env.TAG ?? '';
const expected = tag.replace(/^v/, '');
const pkg = JSON.parse(readFileSync('package.json', 'utf8')).version;
const cargo = readFileSync('src-tauri/Cargo.toml', 'utf8').match(/^version = "([^"]+)"/m)?.[1];

if (!tag.startsWith('v') || expected !== pkg || expected !== cargo) {
  console.error(
    `Release tag ${tag || '(missing)'} must be v${pkg} and match src-tauri/Cargo.toml version ${cargo}.`,
  );
  process.exit(1);
}

if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(expected)) {
  console.error(`Release version ${expected} is not semver.`);
  process.exit(1);
}

console.log(`Release tag ${tag} matches package and Cargo version ${expected}.`);
