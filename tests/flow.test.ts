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

test('flow is deterministic and differs from growth', () => {
  const a = flora({ width: 300, height: 300, seed: 'night', generator: 'flow' }).toSVG();
  const b = flora({ width: 300, height: 300, seed: 'night', generator: 'flow' }).toSVG();
  const c = flora({ width: 300, height: 300, seed: 'night' }).toSVG();
  assert.equal(a, b);
  assert.notEqual(a, c);
});

for (const composition of COMPOSITIONS) {
  test(`flow fills ${composition}`, () => {
    for (const seed of [1, 2]) {
      const art = flora({ width: 400, height: 400, seed, composition, generator: 'flow' });
      assert.ok(art.stats.elements > 30, `seed ${seed}: ${art.stats.elements} dabs`);
      assert.ok(outerPoints(art.scene.ops).every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
    }
  });
}

for (const material of MATERIAL_NAMES) {
  test(`flow paints in ${material}`, () => {
    const svg = flora({ width: 220, height: 220, seed: 4, material, generator: 'flow' }).toSVG();
    assert.ok(svg.includes('<path'));
    assert.ok(!svg.includes('NaN'));
  });
}

test('flow stays clear of excluded text', () => {
  const box = { x: 120, y: 90, width: 260, height: 220 };
  for (const seed of [1, 2, 3]) {
    const art = flora({ width: 500, height: 400, seed, composition: 'panel', exclude: [box], padding: 8, generator: 'flow' });
    const inside = outerPoints(art.scene.ops).filter(([x, y]) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height);
    assert.equal(inside.length, 0, `seed ${seed}: ${inside.length} points inside the keep-out`);
  }
});

test('flow keeps whole dabs out of excluded text, even with no padding', () => {
  const box = { x: 120, y: 90, width: 260, height: 220 };
  // A polygon can cover a box corner with no vertex inside the box, so test the corners too.
  const e = 0.01;
  const corners: Pt[] = [[box.x + e, box.y + e], [box.x + box.width - e, box.y + e], [box.x + e, box.y + box.height - e], [box.x + box.width - e, box.y + box.height - e]];
  for (const material of ['ink', 'gouache'] as const) {
    for (let seed = 1; seed <= 12; seed++) {
      const art = flora({ width: 500, height: 400, seed, material, composition: 'panel', exclude: [box], padding: 0, generator: 'flow' });
      const inside = outerPoints(art.scene.ops).filter(([x, y]) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height);
      assert.equal(inside.length, 0, `${material} seed ${seed}: ${inside.length} points inside the keep-out`);
      const covered = shapes(art.scene.ops).filter((s) => corners.some((c) => pointInPolygon(c, s)));
      assert.equal(covered.length, 0, `${material} seed ${seed}: a dab covers a corner of the keep-out`);
    }
  }
});

test('flow keeps clear of a keep-out smaller than a dab', () => {
  const box = { x: 56.14005285506828, y: 236.12672802981155, width: 8, height: 8 };
  for (let seed = 1; seed <= 3; seed++) {
    const art = flora({ width: 1000, height: 1000, seed, material: 'ink', padding: 0, exclude: [box], generator: 'flow' });
    const mid: Pt = [box.x + 4, box.y + 4];
    assert.equal(shapes(art.scene.ops).filter((s) => pointInPolygon(mid, s)).length, 0, `seed ${seed}: a dab covers the box`);
  }
});

test('a ground paints upright strokes at the bottom and keeps the sky above', () => {
  // Stroke angle from each polygon's long axis: its two farthest-apart points.
  const tilt = (s: readonly Pt[]): number => {
    let best = 0;
    let at = 0;
    for (const a of s) for (const b of s) {
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d > best) [best, at] = [d, Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]))];
    }
    return Math.min(at, Math.PI - at);
  };
  for (const seed of [1, 2, 3]) {
    const art = flora({ width: 400, height: 400, seed, style: 'impasto', ground: 0.4 });
    const all = shapes(art.scene.ops);
    const centre = (s: readonly Pt[]): number => s.reduce((n, p) => n + p[1], 0) / s.length;
    const low = all.filter((s) => centre(s) > 400 * 0.75);
    assert.ok(low.length > 30, `seed ${seed}: ${low.length} strokes low down`);
    const upright = low.filter((s) => tilt(s) > Math.PI / 4).length;
    assert.ok(upright / low.length > 0.85, `seed ${seed}: ${upright} of ${low.length} low strokes stand up`);
    assert.notEqual(art.toSVG(), flora({ width: 400, height: 400, seed, style: 'impasto' }).toSVG());
  }
});

test('flow ignores plant and bloomSize', () => {
  const base = { width: 300, height: 300, seed: 1, composition: 'corner', generator: 'flow' } as const;
  const plain = flora(base).toSVG();
  assert.equal(flora({ ...base, bloomSize: 10 }).toSVG().length, plain.length);
  assert.equal(flora({ ...base, plant: { stems: [], blooms: [] } }).toSVG().length, plain.length);
});

test('flow animates from bare to the finished scene', () => {
  const art = flora({ width: 300, height: 300, seed: 5, style: 'impasto' });
  assert.ok(outerPoints(art.frame(0.01).ops).length < outerPoints(art.scene.ops).length * 0.05);
  assert.deepEqual(art.frame(1).ops, art.scene.ops);
});

test('the impasto style is the flow generator with its own colours', () => {
  const a = flora({ width: 300, height: 300, seed: 6, style: 'impasto' }).toSVG();
  const b = flora({ width: 300, height: 300, seed: 6, generator: 'flow', material: 'gouache', palette: 'impasto', surface: 'canvas' }).toSVG();
  assert.equal(a, b);
});

test('flow ids differ from growth ids with the same seed', () => {
  const id = (svg: string): string => /id="([^"-]+-)/.exec(svg)?.[1] ?? '';
  const a = flora({ width: 300, height: 300, seed: 7, material: 'watercolor', generator: 'flow' }).toSVG();
  const b = flora({ width: 300, height: 300, seed: 7, material: 'watercolor' }).toSVG();
  assert.notEqual(id(a), id(b));
});

test('an unknown generator is an error', () => {
  // @ts-expect-error: not a generator
  assert.throws(() => flora({ width: 100, height: 100, generator: 'spray' }), /unknown generator/);
});
