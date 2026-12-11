import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GOLDEN_FILE, changed, fingerprints } from './golden-cases.ts';

test('the same seed still gives the same ornament (golden fingerprints)', () => {
  const old = JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) as Record<string, string>;
  const diff = changed(old, fingerprints());
  assert.deepEqual(diff, [], `output changed for: ${diff.join(', ')}. If intended, re-record with npm run golden -- --write`);
});
