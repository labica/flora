/** A mind-map-like plant for benchmarks: a radial tree of nodes, a bloom at each, label boxes kept clear. */
import { Rng } from '../src/index.ts';
import type { Box, Planted, PlantedBloom, PlantedStem } from '../src/index.ts';

export function mindMap(n: number, w: number, h: number, seed = 1): { plant: Planted; exclude: Box[] } {
  const r = new Rng(seed);
  const root = { x: w / 2, y: h / 2, a: 0, depth: 0 };
  const nodes = [root];
  const stems: PlantedStem[] = [];
  const blooms: PlantedBloom[] = [{ at: [root.x, root.y], radius: 46, facing: -Math.PI / 2 }];
  const exclude: Box[] = [{ x: root.x - 90, y: root.y + 50, width: 180, height: 30 }];
  const ring = Math.min(w, h) * 0.16;
  let parentIndex = 0;
  while (nodes.length < n) {
    const p = nodes[parentIndex % nodes.length]!;
    const kids = p.depth === 0 ? 6 : 3;
    for (let k = 0; k < kids && nodes.length < n; k++) {
      const a = p.depth === 0 ? (k / kids) * Math.PI * 2 : p.a + (k - (kids - 1) / 2) * (0.5 / p.depth) + r.jit(0.08);
      const len = ring * (p.depth === 0 ? 1.2 : 0.95 / Math.sqrt(p.depth));
      const c = { x: p.x + Math.cos(a) * len, y: p.y + Math.sin(a) * len, a, depth: p.depth + 1 };
      nodes.push(c);
      const line: [number, number][] = [];
      const bend = r.jit(0.25);
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const off = Math.sin(t * Math.PI) * bend * len * 0.3;
        line.push([p.x + (c.x - p.x) * t - Math.sin(a) * off, p.y + (c.y - p.y) * t + Math.cos(a) * off]);
      }
      stems.push({ line, widths: [Math.max(1.2, 4 - p.depth), Math.max(0.8, 3 - p.depth)] });
      blooms.push({ at: [c.x, c.y], radius: Math.max(12, 30 - c.depth * 5), facing: a });
      exclude.push({ x: c.x + 18, y: c.y - 10, width: 110, height: 20 });
    }
    parentIndex++;
  }
  return { plant: { stems, blooms }, exclude };
}
