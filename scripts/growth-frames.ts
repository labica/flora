/** Writes growth frames for the README demo GIF to demo/out/gif/NNN.svg.
 *  Usage: growth-frames.ts [frames]   then rasterise each with shot.mjs and join with ffmpeg. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { flora } from '../src/flora.ts';
import { toSVG } from '../src/scene/svg.ts';
import type { StyleName } from '../src/styles.ts';

const frames = Number(process.argv[2] ?? 36);
const W = 300;
const H = 380;
const GAP = 12;
const pieces: { style: StyleName; seed: string }[] = [
  { style: 'morris', seed: 'readme-1' },
  { style: 'najeon', seed: 'readme-2' },
  { style: 'delft', seed: 'readme-3' },
];
const arts = pieces.map((p) => flora({ width: W, height: H, seed: p.seed, style: p.style, composition: 'panel' }));
const total = W * pieces.length + GAP * (pieces.length - 1);
mkdirSync('demo/out/gif', { recursive: true });
for (let f = 0; f < frames; f++) {
  const eased = (f / (frames - 1)) ** 2.2; // most growth happens early in frame(); slow that part down
  const inner = arts
    .map((art, i) => toSVG(art.frame(eased), { idPrefix: `p${i}f${f}` }).replace('<svg', `<svg x="${i * (W + GAP)}" y="0" width="${W}" height="${H}"`))
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${H}" width="${total}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>${inner}</svg>`;
  writeFileSync(`demo/out/gif/${String(f).padStart(3, '0')}.svg`, svg);
}
console.log(`${frames} frames, ${total}x${H}`);
