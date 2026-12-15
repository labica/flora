import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatUnits } from '../src/scene/svg.ts';

/** The formatter it replaced: same text for every whole number of tenths. */
const old = (v: number): string => (v / 10).toString().replace(/^(-?)0\./, '$1.');

test('tenths format exactly as before, including -0 and large values', () => {
  for (let v = -200000; v <= 200000; v++) if (formatUnits(v) !== old(v)) assert.fail(`${v}: ${formatUnits(v)} vs ${old(v)}`);
  for (const v of [-0, 1e9 + 7, -(1e9 + 3), 2 ** 40 + 1]) assert.equal(formatUnits(v), old(v));
});

test('whole pixels and hundredths format like plain numbers', () => {
  for (let v = -3000; v <= 3000; v++) {
    assert.equal(formatUnits(v, 0), String(v));
    assert.equal(formatUnits(v, 2), (v / 100).toString().replace(/^(-?)0\./, '$1.'));
  }
});
