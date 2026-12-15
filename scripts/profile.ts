/**
 * Top self-time functions for one look, from a V8 CPU profile.
 *   node --experimental-strip-types scripts/profile.ts '{"style":"morris"}' [svg|gen|both]
 */
import { Session } from 'node:inspector/promises';
import { flora } from '../src/index.ts';
import type { FloraOptions } from '../src/index.ts';
import { mindMap } from './mindmap.ts';

const given = JSON.parse(process.argv[2] ?? '{}') as Partial<FloraOptions> & { mindmap?: number };
const o = { width: 640, height: 760, seed: 7, ...given } as FloraOptions;
// {"mindmap": 80, "width": 2400, "height": 1600, "style": "sketch"}: the mind-map load of bench-plant.
if (given.mindmap) Object.assign(o, mindMap(given.mindmap, o.width, o.height), { seed: 'mindmap', surface: 'transparent' }, given.bloomSize ? { density: 0.7, padding: 2 } : {});
const what = process.argv[3] ?? 'both';
flora(o).toSVG();
const session = new Session();
session.connect();
await session.post('Profiler.enable');
await session.post('Profiler.setSamplingInterval', { interval: 100 });
const art = flora(o);
await session.post('Profiler.start');
for (let i = 0; i < 5; i++) {
  if (what !== 'svg') flora(o);
  if (what !== 'gen') art.toSVG();
}
const { profile } = await session.post('Profiler.stop');
const self = new Map<string, number>();
const total = profile.samples!.length;
const counts = new Map<number, number>();
for (const s of profile.samples!) counts.set(s, (counts.get(s) ?? 0) + 1);
for (const n of profile.nodes) {
  const c = counts.get(n.id) ?? 0;
  if (!c) continue;
  const f = n.callFrame;
  const key = `${f.functionName || '(anon)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`;
  self.set(key, (self.get(key) ?? 0) + c);
}
for (const [k, c] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 18)) console.log(`${((c / total) * 100).toFixed(1).padStart(5)}%  ${k}`);
// A fourth argument names a function whose callers to list, by the time spent in it.
const target = process.argv[4];
if (target) {
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const callers = new Map<string, number>();
  for (const n of profile.nodes) {
    if (n.callFrame.functionName !== target) continue;
    const c = counts.get(n.id) ?? 0;
    const p = byId.get(parent.get(n.id) ?? -1);
    if (!c || !p) continue;
    const key = `${p.callFrame.functionName || '(anon)'} ${p.callFrame.url.split('/').slice(-2).join('/')}:${p.callFrame.lineNumber + 1}`;
    callers.set(key, (callers.get(key) ?? 0) + c);
  }
  console.log(`callers of ${target}:`);
  for (const [k, c] of [...callers].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`${((c / total) * 100).toFixed(1).padStart(5)}%  ${k}`);
}
