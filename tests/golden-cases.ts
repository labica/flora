/**
 * Output fingerprints: a short hash of the SVG and of an animation frame for a spread of options.
 * tests/golden.json holds the recorded ones; tests/golden.test.ts fails when any changes, and
 * `npm run golden` lists which. Re-record with `npm run golden -- --write` only when a change of
 * output is intended, since the same seed must keep giving the same ornament.
 */
import { createHash } from 'node:crypto';
import { MATERIAL_NAMES, STYLE_NAMES, flora, identity, lineBoxes } from '../src/index.ts';
import type { CompositionName, FloraOptions } from '../src/index.ts';
import { mindMap } from '../scripts/mindmap.ts';

const COMPOSITIONS: CompositionName[] = ['panel', 'margin', 'marginRight', 'corner', 'frame', 'header', 'footer', 'band', 'wreath', 'rosette', 'tile', 'arch', 'bouquet', 'specimen', 'scatter', 'emblem'];

export const GOLDEN_FILE = new URL('./golden.json', import.meta.url);

function cases(): Record<string, FloraOptions> {
  const out: Record<string, FloraOptions> = {};
  for (const style of STYLE_NAMES) for (const seed of [1, 'x/y.md']) out[`style ${style} ${seed}`] = { width: 360, height: 300, seed, style };
  for (const composition of COMPOSITIONS) for (const seed of [1, 2]) out[`composition ${composition} ${seed}`] = { width: 400, height: 400, seed, composition };
  for (const material of MATERIAL_NAMES) out[`material ${material}`] = { width: 300, height: 300, seed: 3, material };
  out['exclude'] = { width: 500, height: 400, seed: 4, exclude: [{ x: 150, y: 100, width: 200, height: 160 }] };
  out['lines'] = {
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
  out['invent'] = { width: 360, height: 360, seed: 6, flowers: 'invent' };
  out['plant'] = {
    width: 400,
    height: 300,
    seed: 7,
    plant: {
      stems: [{ line: [[40, 260], [150, 200], [260, 150], [360, 60]], widths: [4, 1.5] }],
      blooms: [{ at: [360, 60], radius: 40, facing: -0.8 }, { at: [150, 200], radius: 26, facing: -1.5, flower: 1, variant: 0 }],
    },
  };
  out['identity'] = { width: 64, height: 64, composition: 'emblem', ...identity('docs/a.md', 'docs') };
  out['low detail'] = { width: 300, height: 300, seed: 8, detail: 0.1 };
  out['dense'] = { width: 300, height: 300, seed: 9, density: 1.5, sway: 0.2 };
  // The free-space field across wrapped seams and around keep-out boxes, under every generator.
  for (const generator of ['flow', 'band'] as const)
    for (const composition of ['tile', 'band'] as const)
      out[`${generator} ${composition}`] = { width: 360, height: 260, seed: 11, generator, composition, ground: 0.25, exclude: [{ x: 120, y: 80, width: 120, height: 90 }] };
  out['grow tile exclude'] = { width: 360, height: 260, seed: 11, composition: 'tile', exclude: [{ x: 120, y: 80, width: 120, height: 90 }] };
  // Many keep-out boxes (one per line or label) and a large planted tree: the indexed paths.
  const lines = lineBoxes(Array.from({ length: 24 }, (_, i) => ({ x: 60 + (i % 3) * 10, y: 30 + i * 22, width: 300 - ((i * 37) % 140), height: 16 })));
  out['many lines'] = { width: 560, height: 600, seed: 12, exclude: lines };
  out['many lines swell'] = { width: 560, height: 600, seed: 12, style: 'swell', exclude: lines };
  out['many lines impasto'] = { width: 560, height: 600, seed: 12, style: 'impasto', exclude: lines };
  const map = mindMap(40, 900, 640);
  out['mind map'] = { width: 900, height: 640, seed: 'mindmap', plant: map.plant, exclude: map.exclude };
  out['mind map sketch'] = { width: 900, height: 640, seed: 'mindmap', style: 'sketch', plant: map.plant, exclude: map.exclude };
  // As MilkMind's garden worker asks: small blooms, so fillers fail often and the exclude list grows.
  out['mind map small blooms'] = { width: 900, height: 640, seed: 'mindmap', style: 'delft', surface: 'transparent', plant: map.plant, exclude: map.exclude, padding: 2, bloomSize: 18, density: 0.7 };
  return out;
}

const digest = (s: string): string => createHash('sha1').update(s).digest('hex').slice(0, 16);

export function fingerprints(): Record<string, string> {
  const now: Record<string, string> = {};
  for (const [name, o] of Object.entries(cases())) {
    const art = flora(o);
    now[name] = digest(art.toSVG());
    now[`${name} @frame`] = digest(JSON.stringify(art.frame(0.4).ops));
  }
  return now;
}

/** Names whose fingerprint differs, including ones only one side has. */
export function changed(old: Record<string, string>, now: Record<string, string>): string[] {
  return Object.keys({ ...old, ...now }).filter((k) => old[k] !== now[k]);
}
