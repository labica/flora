import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MATERIAL_NAMES, flora } from '../src/index.ts';
import type { CompositionName, DrawOp } from '../src/index.ts';
import { pointInPolygon } from '../src/core/geom.ts';
import type { Pt } from '../src/core/geom.ts';

const COMPOSITIONS: CompositionName[] = ['panel', 'margin', 'marginRight', 'corner', 'frame', 'header', 'footer', 'band', 'wreath', 'rosette', 'tile', 'arch', 'bouquet', 'specimen', 'scatter', 'emblem'];

function outerPoints(ops: readonly DrawOp[], out: Pt[] = []): Pt[] {
  for (const o of ops) {
    if (o.op === 'group') {
      if (!o.clip) outerPoints(o.ops, out);
    } else for (const s of o.subs) out.push(...s.pts);
  }
  return out;
}

function shapes(ops: readonly DrawOp[], out: (readonly Pt[])[] = []): (readonly Pt[])[] {
  for (const o of ops) {
    if (o.op === 'group') {
      if (!o.clip) shapes(o.ops, out);
    } else for (const s of o.subs) if (s.closed) out.push(s.pts);
  }
  return out;
}

test('band is deterministic and differs from growth and flow', () => {
  const a = flora({ width: 300, height: 300, seed: 'sea', generator: 'band' }).toSVG();
  const b = flora({ width: 300, height: 300, seed: 'sea', generator: 'band' }).toSVG();
  assert.equal(a, b);
  assert.notEqual(a, flora({ width: 300, height: 300, seed: 'sea' }).toSVG());
  assert.notEqual(a, flora({ width: 300, height: 300, seed: 'sea', generator: 'flow' }).toSVG());
});

for (const composition of COMPOSITIONS) {
  test(`band fills ${composition}`, () => {
    for (const seed of [1, 2]) {
      const art = flora({ width: 400, height: 400, seed, composition, generator: 'band', ground: 0.2 });
      assert.ok(art.stats.elements > 5, `seed ${seed}: ${art.stats.elements} pieces`);
      assert.ok(outerPoints(art.scene.ops).every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
    }
  });
}

for (const material of MATERIAL_NAMES) {
  test(`band paints in ${material}`, () => {
    const svg = flora({ width: 220, height: 220, seed: 4, material, generator: 'band', ground: 0.2 }).toSVG();
    assert.ok(svg.includes('<path'));
    assert.ok(!svg.includes('NaN'));
  });
}

test('band keeps clear of excluded text, corners and all, with no padding', () => {
  const box = { x: 120, y: 90, width: 260, height: 220 };
  const e = 0.01;
  const corners: Pt[] = [[box.x + e, box.y + e], [box.x + box.width - e, box.y + e], [box.x + e, box.y + box.height - e], [box.x + box.width - e, box.y + box.height - e]];
  for (const material of ['ink', 'gouache'] as const) {
    for (let seed = 1; seed <= 8; seed++) {
      const art = flora({ width: 500, height: 400, seed, material, composition: 'panel', exclude: [box], padding: 0, generator: 'band', ground: 0.2 });
      const inside = outerPoints(art.scene.ops).filter(([x, y]) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height);
      assert.equal(inside.length, 0, `${material} seed ${seed}: ${inside.length} points inside the keep-out`);
      assert.equal(shapes(art.scene.ops).filter((s) => corners.some((c) => pointInPolygon(c, s))).length, 0, `${material} seed ${seed}: a shape covers a corner`);
    }
  }
});

test('band keeps clear of a keep-out whose edges fall between columns', () => {
  const box = { x: 120.5, y: 90.5, width: 260, height: 220 };
  const e = 0.01;
  const corners: Pt[] = [[box.x + e, box.y + e], [box.x + box.width - e, box.y + e], [box.x + e, box.y + box.height - e], [box.x + box.width - e, box.y + box.height - e]];
  for (let seed = 1; seed <= 6; seed++) {
    const art = flora({ width: 500, height: 400, seed, material: 'gouache', padding: 0, exclude: [box], generator: 'band', ground: 0.2 });
    assert.equal(shapes(art.scene.ops).filter((s) => corners.some((c) => pointInPolygon(c, s))).length, 0, `seed ${seed}: a shape covers a corner`);
  }
  // A keep-out narrower than the column step.
  const thin = { x: 201.3, y: 50, width: 0.8, height: 300 };
  const art = flora({ width: 500, height: 400, seed: 1, material: 'gouache', padding: 0, exclude: [thin], generator: 'band' });
  const probe: Pt = [201.7, 200];
  assert.equal(shapes(art.scene.ops).filter((s) => pointInPolygon(probe, s)).length, 0, 'a shape covers the thin keep-out');
});

test('band keeps clear of a keep-out smaller than a crest', () => {
  for (let seed = 1; seed <= 3; seed++) {
    const box = { x: 200 + seed * 37, y: 120 + seed * 23, width: 6, height: 6 };
    const art = flora({ width: 600, height: 400, seed, material: 'gouache', padding: 0, exclude: [box], generator: 'band' });
    const mid: Pt = [box.x + 3, box.y + 3];
    assert.equal(shapes(art.scene.ops).filter((s) => pointInPolygon(mid, s)).length, 0, `seed ${seed}: a shape covers the box`);
  }
});

test('ground adds sand at the shore side', () => {
  const sea = flora({ width: 400, height: 300, seed: 3, style: 'swell', ground: 0 });
  const beach = flora({ width: 400, height: 300, seed: 3, style: 'swell', ground: 0.3 });
  // The sea palette's sand ink only shows when there is sand.
  const sandy = (svg: string): boolean => /#e[0-9a-f]{5}|#d[0-9a-f]{5}|#c[0-9a-f]{5}/i.test(svg);
  assert.notEqual(sea.toSVG(), beach.toSVG());
  assert.ok(sandy(beach.toSVG()));
});

test('band animates from bare to the finished scene', () => {
  const art = flora({ width: 300, height: 300, seed: 5, style: 'swell' });
  assert.ok(art.frame(0.001).ops.length < art.scene.ops.length * 0.2);
  assert.deepEqual(art.frame(1).ops, art.scene.ops);
});

test('the swell style is the band generator with its own colours', () => {
  const a = flora({ width: 300, height: 300, seed: 6, style: 'swell' }).toSVG();
  const b = flora({ width: 300, height: 300, seed: 6, generator: 'band', material: 'gouache', palette: 'sea', surface: 'cream', ground: 0.22 }).toSVG();
  assert.equal(a, b);
});

test('band paints to the far edge of an odd-width region', () => {
  const region = { bounds: [0, 0, 301, 200] as const, contains: (x: number, y: number) => x >= 0 && x <= 301 && y >= 0 && y <= 200 };
  const art = flora({ width: 301, height: 200, seed: 2, generator: 'band', region });
  const right = Math.max(...shapes(art.scene.ops).map((s) => Math.max(...s.map((p) => p[0]))));
  assert.ok(right >= 300.9, `painted to x=${right}`);
});

test('a filled band region reports no emptiness', () => {
  for (const composition of ['panel', 'tile', 'band'] as const) {
    const art = flora({ width: 600, height: 600, seed: 1, composition, generator: 'band' });
    assert.ok(art.stats.emptiness < 0.05, `${composition}: emptiness ${art.stats.emptiness}`);
  }
});

test('a band tile repeats across its depth without a seam', () => {
  // With both axes wrapping, the band at the top is the band at the bottom coming round again:
  // the same fill colour touches both edges.
  // both edges are painted all along, in the same band colour at each point.
  for (const seed of [1, 2, 3, 4]) {
    const art = flora({ width: 300, height: 300, seed, composition: 'tile', generator: 'band', material: 'gouache', palette: 'sea', ground: 0.3 });
    // Bands only: crests and foam are white and need not line up across the seam.
    const fills = (art.scene.ops.filter((o) => o.op === 'fill') as Extract<DrawOp, { op: 'fill' }>[]).filter((f) => !/^#f/i.test(String(f.paint)));
    const colourAt = (p: Pt): string | undefined => {
      let hit: string | undefined;
      for (const f of fills) if (pointInPolygon(p, f.subs[0]!.pts)) hit = String(f.paint);
      return hit;
    };
    for (let x = 3; x < 300; x += 6) {
      const top = colourAt([x, 0.01]);
      const bottom = colourAt([x, 299.99]);
      assert.ok(top && bottom, `seed ${seed}: background shows at x=${x} (${top ? 'bottom' : 'top'})`);
      // Shapes follow the waves column by column, two pixels apart, so where a wave crosses the
      // seam the two sides may disagree within a column; anywhere else they must match.
      const crossing = colourAt([x - 2, 0.01]) !== colourAt([x + 2, 0.01]) || colourAt([x - 2, 299.99]) !== colourAt([x + 2, 299.99]);
      if (!crossing) assert.equal(top, bottom, `seed ${seed}: the seam changes colour at x=${x}`);
    }
  }
});

test('a watercolor band tile keeps its shading across the seam', () => {
  // Where on its gradient a point sits: 0 at `from`, 1 at `to`.
  const along = (paint: unknown, p: Pt): number | undefined => {
    if (typeof paint !== 'object' || !paint || (paint as { type?: string }).type !== 'linear') return undefined;
    const { from, to } = paint as { from: Pt; to: Pt };
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    return ((p[0] - from[0]) * dx + (p[1] - from[1]) * dy) / (dx * dx + dy * dy || 1);
  };
  for (const seed of [1, 2]) {
    const art = flora({ width: 300, height: 300, seed, composition: 'tile', generator: 'band', material: 'watercolor', palette: 'sea' });
    const fills = art.scene.ops.filter((o) => o.op === 'fill') as Extract<DrawOp, { op: 'fill' }>[];
    const at = (p: Pt): Extract<DrawOp, { op: 'fill' }> | undefined => {
      let hit;
      for (const f of fills) if (typeof f.paint === 'object' && pointInPolygon(p, f.subs[0]!.pts)) hit = f;
      return hit;
    };
    for (let x = 15; x < 300; x += 30) {
      const top = at([x, 0.01]);
      const bottom = at([x, 299.99]);
      if (!top || !bottom) continue;
      // Where a wave crosses the seam the two sides can be different bands within a column.
      const stops = (f: Extract<DrawOp, { op: 'fill' }>): string => JSON.stringify((f.paint as { stops?: unknown }).stops);
      if (stops(top) !== stops(bottom)) continue;
      const a = along(top.paint, [x, 0.01]);
      const b = along(bottom.paint, [x, 299.99]);
      if (a === undefined || b === undefined) continue;
      assert.ok(Math.abs(a - b) < 0.08, `seed ${seed} x=${x}: shading ${a.toFixed(2)} at the top, ${b.toFixed(2)} at the bottom`);
    }
  }
});

test('band outlines keep their stroke width off excluded text', () => {
  const box = { x: 120.1, y: 90.1, width: 260, height: 220 };
  for (const material of ['stainedGlass', 'cloisonne', 'ink', 'neon'] as const) {
    const art = flora({ width: 500, height: 400, seed: 1, material, padding: 0, exclude: [box], generator: 'band', ground: 0.2 });
    for (const o of art.scene.ops) {
      if (o.op !== 'stroke') continue;
      const half = o.width / 2;
      const hit = o.subs.some((s) => s.pts.some(([x, y]) => x > box.x - half && x < box.x + box.width + half && y > box.y - half && y < box.y + box.height + half));
      assert.ok(!hit, `${material}: a ${o.width}px outline reaches into the keep-out`);
    }
  }
});

test('neon foam keeps its glow off a small excluded box', () => {
  const box = { x: 692, y: 480, width: 4, height: 4 };
  const art = flora({ width: 800, height: 600, seed: 1, ground: 0.2, padding: 0, exclude: [box], material: 'neon', generator: 'band' });
  for (const o of art.scene.ops) {
    if (o.op !== 'stroke') continue;
    const half = o.width / 2;
    const hit = o.subs.some((s) => s.pts.some(([x, y]) => x > box.x - half && x < box.x + box.width + half && y > box.y - half && y < box.y + box.height + half));
    assert.ok(!hit, `a ${o.width}px stroke reaches into the keep-out`);
  }
});

test('an outlined band tile draws no lines along its cut edges', () => {
  for (const material of ['stainedGlass', 'ink', 'cloisonne', 'neon'] as const) {
    const art = flora({ width: 300, height: 300, seed: 1, composition: 'tile', generator: 'band', material });
    // A stroke running along a tile edge: two points in a row on the same edge line.
    const onEdge = (a: Pt, b: Pt): boolean =>
      ([0, 300] as const).some((e) => (Math.abs(a[0] - e) < 0.01 && Math.abs(b[0] - e) < 0.01) || (Math.abs(a[1] - e) < 0.01 && Math.abs(b[1] - e) < 0.01));
    for (const o of art.scene.ops) {
      if (o.op !== 'stroke') continue;
      for (const s of o.subs) {
        const pts = s.closed ? [...s.pts, s.pts[0]!] : s.pts;
        for (let i = 0; i + 1 < pts.length; i++) assert.ok(!onEdge(pts[i]!, pts[i + 1]!), `${material}: a stroke runs along the tile edge`);
      }
    }
  }
});

test('band animation never covers excluded text', () => {
  const box = { x: 120, y: 90, width: 260, height: 220 };
  const art = flora({ width: 500, height: 400, seed: 1, material: 'gouache', padding: 0, exclude: [box], generator: 'band', ground: 0.2 });
  for (const p of [0.03, 0.07, 0.2, 0.5, 0.8]) {
    const inside = outerPoints(art.frame(p).ops).filter(([x, y]) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height);
    assert.equal(inside.length, 0, `frame ${p}: ${inside.length} points inside the keep-out`);
  }
});

test('band ignores plant and bloomSize', () => {
  const base = { width: 300, height: 300, seed: 1, composition: 'corner', generator: 'band' } as const;
  const plain = flora(base).toSVG().length;
  assert.equal(flora({ ...base, bloomSize: 10 }).toSVG().length, plain);
  assert.equal(flora({ ...base, plant: { stems: [], blooms: [] } }).toSVG().length, plain);
});
