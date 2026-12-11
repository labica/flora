/**
 * A contact sheet for one kit, or the flow generator, across layouts and materials.
 * Usage: kitsheet.ts [kit|flow] [seed]. Writes demo/out/kit-<kit>.html.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { flora } from '../src/flora.ts';
import type { FloraOptions, KitName } from '../src/flora.ts';

const kit = (process.argv[2] ?? 'travel') as KitName | 'flow' | 'band';
const seed = process.argv[3] ?? 11;
const base: FloraOptions =
  kit === 'flow'
    ? { width: 0, height: 0, style: 'impasto' }
    : kit === 'band'
    ? { width: 0, height: 0, style: 'swell' }
    : { width: 0, height: 0, kit, palette: 'boarding', material: 'gouache', surface: 'paper', density: 0.7, sway: 0.7 };
const set: [string, Partial<FloraOptions>][] = [
  ['panel', { composition: 'panel', width: 420, height: 520 }],
  ['corner', { composition: 'corner', width: 420, height: 420 }],
  ['frame', { composition: 'frame', width: 420, height: 520 }],
  ['scatter', { composition: 'scatter', width: 420, height: 420 }],
  ['band', { composition: 'band', width: 860, height: 160 }],
  ['header', { composition: 'header', width: 860, height: 200 }],
  ['text', { composition: 'panel', width: 420, height: 420, exclude: [{ x: 80, y: 120, width: 260, height: 180 }] }],
  ['emblem', { composition: 'emblem', width: 120, height: 120 }],
  ['watercolor', { composition: 'panel', width: 420, height: 420, material: 'watercolor' }],
  ['riso', { composition: 'panel', width: 420, height: 420, material: 'riso' }],
  ['ink', { composition: 'panel', width: 420, height: 420, material: 'ink', palette: 'mono' }],
  ['neon', { composition: 'panel', width: 420, height: 420, material: 'neon', surface: 'night' }],
];
// Every hero once, by index, for checking shapes by eye.
const lineup = Array.from({ length: 14 }, (_, i) => ({ at: [70 + (i % 7) * 120, 90 + Math.floor(i / 7) * 150] as [number, number], radius: 50, facing: -Math.PI / 2, flower: i, variant: i % 3 }));
if (kit === 'travel') set.unshift(['heroes', { width: 860, height: 320, plant: { stems: [], blooms: lineup } }]);
if (kit === 'flow') set.unshift(['wheat header', { composition: 'header', width: 860, height: 300, ground: 0.4 }], ['wheat panel', { composition: 'panel', width: 420, height: 420, ground: 0.35 }], ['wheat text', { composition: 'panel', width: 420, height: 420, ground: 0.3, exclude: [{ x: 80, y: 80, width: 260, height: 140 }] }]);
if (kit === 'band') set.unshift(['header', { composition: 'header', width: 860, height: 300 }], ['no sand', { composition: 'band', width: 860, height: 160, ground: 0 }]);
if (kit === 'flow' || kit === 'band') set.push(['tile', { composition: 'tile', width: 300, height: 300 }], ['rosette', { composition: 'rosette', width: 420, height: 420 }], ['embroidery', { composition: 'panel', width: 420, height: 420, material: 'embroidery' }]);
let html = '<!doctype html><body style="margin:12px;background:#ddd;display:flex;flex-wrap:wrap;align-items:flex-start;gap:10px;width:1740px">';
for (const [label, o] of set) {
  const art = flora({ ...base, seed, ...o } as FloraOptions);
  const box = o.exclude?.[0];
  const svg = box ? art.toSVG().replace('</svg>', `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="none" stroke="#c00" stroke-dasharray="4 3"/></svg>`) : art.toSVG();
  console.log(label, art.stats);
  html += `<figure style="margin:0;background:#fff"><figcaption style="font:12px sans-serif">${kit} / ${label}</figcaption>${svg}</figure>`;
}
mkdirSync('demo/out', { recursive: true });
writeFileSync(`demo/out/kit-${kit}.html`, html);
console.log(`demo/out/kit-${kit}.html`);
