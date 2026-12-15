/**
 * A mind-map-like load: a tree of nodes with caller-routed stems, a bloom at every node and a
 * label box beside each kept clear. Times flora(), toSVG, frame(p) and drawScene (JS side only,
 * on a context that records nothing; scripts/bench-canvas.mjs times a real canvas).
 *   node --experimental-strip-types scripts/bench-plant.ts [--nodes 80] [--runs 3] [--width 2400 --height 1600] [--style delft] [--no-exclude]
 */
import { drawScene, flora } from '../src/index.ts';
import type { Ctx2D, FloraOptions, StyleName } from '../src/index.ts';
import { mindMap } from './mindmap.ts';

const arg = (name: string, d?: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? d : process.argv[i + 1];
};
const N = Number(arg('nodes', '80'));
const RUNS = Number(arg('runs', '3'));
const W = Number(arg('width', '2400'));
const H = Number(arg('height', '1600'));
const style = arg('style', 'delft') as StyleName;
const withExclude = !process.argv.includes('--no-exclude');

const { plant, exclude } = mindMap(N, W, H);
// --unit N passes bloomSize, density 0.7 and padding 2, as MilkMind's floraGarden.worker does.
const unit = arg('unit') ? Number(arg('unit')) : undefined;
const o: FloraOptions = {
  width: W,
  height: H,
  seed: 'mindmap',
  style,
  plant,
  exclude: withExclude ? exclude : undefined,
  surface: 'transparent',
  ...(unit ? { bloomSize: unit, density: 0.7, padding: 2 } : {}),
};

const gradient = { addColorStop: (): void => {} };
const noop = (): typeof gradient => gradient;
const ctx = new Proxy({} as Record<string, unknown>, {
  get: (t, k) => (k in t ? t[k as string] : noop),
  set: (t, k, v) => {
    t[k as string] = v;
    return true;
  },
}) as unknown as Ctx2D;

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[xs.length >> 1]!;
const time = (fn: () => void, runs = RUNS): number => {
  const ts: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    fn();
    ts.push(performance.now() - t0);
  }
  return median(ts);
};

let art = flora(o);
const gen = time(() => {
  art = flora(o);
});
const svg = time(() => void art.toSVG({ title: String(Math.random()) }));
const frames = [0.2, 0.5, 0.8];
const frame = time(() => {
  for (const p of frames) art.frame(p);
}) / frames.length;
const scene = art.frame(0.5);
const draw = time(() => drawScene(ctx, scene));
console.log(`nodes ${N} · ${W}x${H} · ${style} · exclude ${withExclude ? exclude.length : 0}`);
console.log(`elements ${art.stats.elements} · ops ${art.stats.ops}`);
console.log(`flora() ${gen.toFixed(0)} ms · toSVG ${svg.toFixed(0)} ms · frame(p) ${frame.toFixed(1)} ms · drawScene(js) ${draw.toFixed(1)} ms`);
