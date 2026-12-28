#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";

const [manifestPath, assetsPath, repo, tag] = process.argv.slice(2);
if (!manifestPath || !assetsPath || !repo || !tag) {
  console.error(
    "usage: normalize-updater-manifest.mjs <latest.json> <release-assets.json> <owner/repo> <tag>",
  );
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const assets = JSON.parse(readFileSync(assetsPath, "utf8"));
const assetList = Array.isArray(assets) ? assets : assets.assets;
if (!Array.isArray(assetList)) {
  throw new Error("release-assets.json does not contain an assets array");
}

const nameByApiId = new Map();
for (const asset of assetList) {
  const match = /\/releases\/assets\/(\d+)$/.exec(asset.apiUrl ?? "");
  if (match && typeof asset.name === "string") {
    nameByApiId.set(match[1], asset.name);
  }
}

let normalized = 0;
for (const [target, platform] of Object.entries(manifest.platforms ?? {})) {
  const url = platform?.url;
  if (typeof url !== "string") {
    throw new Error(`${target} has no update URL`);
  }
  const apiMatch = /^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/releases\/assets\/(\d+)$/.exec(url);
  if (apiMatch) {
    const name = nameByApiId.get(apiMatch[1]);
    if (!name) {
      throw new Error(`${target} references missing release asset ${apiMatch[1]}`);
    }
    platform.url = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(name)}`;
    normalized += 1;
  } else if (!/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//.test(url)) {
    throw new Error(`${target} has an unsupported update URL: ${url}`);
  }
}

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Normalized ${normalized} updater URLs`);
