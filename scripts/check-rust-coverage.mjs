import { readFileSync } from 'node:fs';

const lcovPath = process.argv[2] ?? 'lcov.info';
const thresholds = {
  'crates/istorya-core/src/ai.rs': 90,
  'crates/istorya-core/src/ai_manager.rs': 75,
  'crates/istorya-core/src/backup.rs': 85,
  'crates/istorya-core/src/db.rs': 65,
  'crates/istorya-core/src/map.rs': 80,
  'crates/istorya-core/src/portable.rs': 65,
  'crates/istorya-core/src/reader.rs': 75,
  'crates/istorya-core/src/settings.rs': 75,
  'crates/istorya-core/src/sync.rs': 85,
  'crates/istorya-core/src/updater.rs': 90,
};

let source = '';
let linesFound = 0;
let linesHit = 0;
const results = new Map();
for (const line of readFileSync(lcovPath, 'utf8').split(/\r?\n/)) {
  if (line.startsWith('SF:')) {
    source = line.slice(3).replaceAll('\\', '/');
    linesFound = 0;
    linesHit = 0;
  } else if (line.startsWith('LF:')) {
    linesFound = Number(line.slice(3));
  } else if (line.startsWith('LH:')) {
    linesHit = Number(line.slice(3));
  } else if (line === 'end_of_record' && source) {
    for (const suffix of Object.keys(thresholds)) {
      if (source.endsWith(`/${suffix}`) || source === suffix) {
        results.set(suffix, linesFound === 0 ? 0 : (100 * linesHit) / linesFound);
      }
    }
  }
}

const failures = [];
for (const [suffix, minimum] of Object.entries(thresholds)) {
  const actual = results.get(suffix);
  if (actual === undefined) {
    failures.push(`${suffix}: missing from ${lcovPath}`);
  } else if (actual < minimum) {
    failures.push(`${suffix}: ${actual.toFixed(2)}% < ${minimum}%`);
  } else {
    console.log(`${suffix}: ${actual.toFixed(2)}% (minimum ${minimum}%)`);
  }
}

if (failures.length > 0) {
  console.error(`Critical Rust coverage below threshold:\n${failures.join('\n')}`);
  process.exit(1);
}
