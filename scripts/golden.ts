/**
 * Output fingerprints (see tests/golden-cases.ts).
 * `npm run golden` lists what changed; `npm run golden -- --write` records tests/golden.json.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { GOLDEN_FILE, changed, fingerprints } from '../tests/golden-cases.ts';

const now = fingerprints();
if (process.argv.includes('--write')) {
  writeFileSync(GOLDEN_FILE, JSON.stringify(now, null, 1) + '\n');
  console.log(`golden: wrote ${Object.keys(now).length} fingerprints`);
} else {
  const old = JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) as Record<string, string>;
  const diff = changed(old, now);
  for (const k of diff) console.log(`changed: ${k}`);
  console.log(diff.length ? `golden: ${diff.length} of ${Object.keys(old).length} changed` : `golden: all ${Object.keys(old).length} identical`);
  process.exitCode = diff.length ? 1 : 0;
}
