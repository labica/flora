/**
 * Output fingerprints for refactors that must not change a single pixel.
 * `npm run golden -- --write` records tests/golden.json; without it, compares and lists differences.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { MATERIAL_NAMES, STYLE_NAMES, flora, identity, lineBoxes } from '../src/index.ts';
import type { CompositionName, FloraOptions } from '../src/index.ts';

const COMPOSITIONS: CompositionName[] = ['panel', 'margin', 'marginRight', 'corner', 'frame', 'header', 'footer', 'band', 'wreath', 'rosette', 'tile', 'arch', 'bouquet', 'specimen', 'scatter', 'emblem'];
const FILE = new URL('../tests/golden.json', import.meta.url);

const cases: Record<string, FloraOptions> = {};
for (const style of STYLE_NAMES) for (const seed of [1, 'x/y.md']) cases[`style ${style} ${seed}`] = { width: 360, height: 300, seed, style };
for (const composition of COMPOSITIONS) for (const seed of [1, 2]) cases[`composition ${composition} ${seed}`] = { width: 400, height: 400, seed, composition };
for (const material of MATERIAL_NAMES) cases[`material ${material}`] = { width: 300, height: 300, seed: 3, material };
cases['exclude'] = { width: 500, height: 400, seed: 4, exclude: [{ x: 150, y: 100, width: 200, height: 160 }] };
cases['lines'] = {
  width: 600,
  height: 400,
  seed: 5,
  composition: 'panel',
  exclude: lineBoxes([
    { x: 40, y: 40, width: 500, height: 20 },
    { x: 40, y: 70, width: 120, height: 20 },
    { x: 40, y: 100, width: 460, height: 20 },
  ]),
};
cases['invent'] = { width: 360, height: 360, seed: 6, flowers: 'invent' };
cases['plant'] = {
  width: 400,
  height: 300,
  seed: 7,
  plant: {
    stems: [{ line: [[40, 260], [150, 200], [260, 150], [360, 60]], widths: [4, 1.5] }],
    blooms: [{ at: [360, 60], radius: 40, facing: -0.8 }, { at: [150, 200], radius: 26, facing: -1.5, flower: 1, variant: 0 }],
  },
};
cases['identity'] = { width: 64, height: 64, composition: 'emblem', ...identity('docs/a.md', 'docs') };
cases['low detail'] = { width: 300, height: 300, seed: 8, detail: 0.1 };
cases['dense'] = { width: 300, height: 300, seed: 9, density: 1.5, sway: 0.2 };

const digest = (s: string): string => createHash('sha1').update(s).digest('hex').slice(0, 16);
const now: Record<string, string> = {};
for (const [name, o] of Object.entries(cases)) {
  const art = flora(o);
  now[name] = digest(art.toSVG());
  now[`${name} @frame`] = digest(JSON.stringify(art.frame(0.4).ops));
}

if (process.argv.includes('--write')) {
  writeFileSync(FILE, JSON.stringify(now, null, 1) + '\n');
  console.log(`golden: wrote ${Object.keys(now).length} fingerprints`);
} else {
  const old = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, string>;
  const diff = Object.keys({ ...old, ...now }).filter((k) => old[k] !== now[k]);
  for (const k of diff) console.log(`changed: ${k}`);
  console.log(diff.length ? `golden: ${diff.length} of ${Object.keys(old).length} changed` : `golden: all ${Object.keys(old).length} identical`);
  process.exitCode = diff.length ? 1 : 0;
}
