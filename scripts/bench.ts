/**
 * Cost per look: generation time, SVG time and size, elements and draw ops.
 *   npm run bench -- [--runs N] [--only regexp] [--json out.json] [--svg '{"lod":0.25}'] [--opt '{"detail":0.5}']
 * Times are medians of N runs (default 5) after one warm-up.
 */
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { STYLE_NAMES, flora } from '../src/index.ts';
import type { CompositionName, FloraOptions, SvgOptions } from '../src/index.ts';

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};
const RUNS = Number(arg('runs') ?? 5);
const svgOptions = JSON.parse(arg('svg') ?? '{}') as SvgOptions;
const extra = JSON.parse(arg('opt') ?? '{}') as Partial<FloraOptions>;
const COMPOSITIONS: CompositionName[] = ['panel', 'margin', 'marginRight', 'corner', 'frame', 'header', 'footer', 'band', 'wreath', 'rosette', 'tile', 'arch', 'bouquet', 'specimen', 'scatter', 'emblem'];

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[xs.length >> 1]!;

interface Row {
  name: string;
  genMs: number;
  svgMs: number;
  rawKB: number;
  gzKB: number;
  elements: number;
  ops: number;
  tags: number;
}

const only = arg('only') ? new RegExp(arg('only')!) : undefined;
const skipped: Row = { name: '', genMs: 0, svgMs: 0, rawKB: 0, gzKB: 0, elements: 0, ops: 0, tags: 0 };

function measure(name: string, o: FloraOptions): Row {
  if (only && !only.test(name)) return { ...skipped, name };
  const opts = { ...o, ...extra } as FloraOptions;
  let art = flora(opts);
  art.toSVG(svgOptions);
  const gen: number[] = [];
  const out: number[] = [];
  let svg = '';
  for (let r = 0; r < RUNS; r++) {
    const t0 = performance.now();
    art = flora(opts);
    const t1 = performance.now();
    svg = art.toSVG(svgOptions);
    const t2 = performance.now();
    gen.push(t1 - t0);
    out.push(t2 - t1);
  }
  return {
    name,
    genMs: median(gen),
    svgMs: median(out),
    rawKB: svg.length / 1e3,
    gzKB: gzipSync(svg).length / 1e3,
    elements: art.stats.elements,
    ops: art.stats.ops,
    tags: (svg.match(/<(path|use) /g) ?? []).length,
  };
}

const rows: Row[] = [];
for (const style of STYLE_NAMES) rows.push(measure(`style ${style}`, { width: 640, height: 760, seed: 7, style }));
for (const composition of COMPOSITIONS) rows.push(measure(`comp ${composition}`, { width: 640, height: 760, seed: 7, composition }));
rows.push(measure('icon 88 emblem', { width: 88, height: 88, seed: 'docs/intro.md', style: 'delft', composition: 'emblem', surface: 'transparent' }));
rows.push(measure('thumb 160 delft', { width: 160, height: 190, seed: 7, style: 'delft' }));

const f = (v: number, d = 1): string => v.toFixed(d);
console.log('| case | gen ms | svg ms | raw KB | gzip KB | elements | ops | path tags |');
console.log('|---|--:|--:|--:|--:|--:|--:|--:|');
for (const r of rows) if (r.ops) console.log(`| ${r.name} | ${f(r.genMs)} | ${f(r.svgMs)} | ${f(r.rawKB, 0)} | ${f(r.gzKB, 0)} | ${r.elements} | ${r.ops} | ${r.tags} |`);
const sum = (k: keyof Row): number => rows.reduce((n, r) => n + (r[k] as number), 0);
console.log(`| **total** | ${f(sum('genMs'))} | ${f(sum('svgMs'))} | ${f(sum('rawKB'), 0)} | ${f(sum('gzKB'), 0)} | ${sum('elements')} | ${sum('ops')} | ${sum('tags')} |`);
const json = arg('json');
if (json) writeFileSync(json, JSON.stringify(rows, null, 1));
