import { writeFileSync } from 'node:fs';

const pubkey = process.env.UPDATER_PUBKEY?.trim();
if (!pubkey) {
  console.error('UPDATER_PUBKEY repository variable is required for release builds.');
  process.exit(1);
}

const releaseConfig = {
  bundle: { createUpdaterArtifacts: true },
  plugins: {
    updater: {
      pubkey,
      requireSignedVersion: true,
    },
  },
};

writeFileSync(
  'src-tauri/tauri.release.conf.json',
  `${JSON.stringify(releaseConfig, null, 2)}\n`,
);
console.log('Wrote release updater configuration.');
