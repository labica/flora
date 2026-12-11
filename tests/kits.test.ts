import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MATERIAL_NAMES, botanyKit, flora, stemPart } from '../src/index.ts';
import type { CompositionName, DrawOp, Kit } from '../src/index.ts';
import { circlePoly } from '../src/core/geom.ts';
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

test('travel kit is deterministic and differs from botany', () => {
  const a = flora({ width: 300, height: 300, seed: 'trip', kit: 'travel' }).toSVG();
  const b = flora({ width: 300, height: 300, seed: 'trip', kit: 'travel' }).toSVG();
  const c = flora({ width: 300, height: 300, seed: 'trip' }).toSVG();
  assert.equal(a, b);
  assert.notEqual(a, c);
});

for (const composition of COMPOSITIONS) {
  test(`travel kit grows in ${composition}`, () => {
    for (const seed of [1, 2]) {
      const art = flora({ width: 400, height: 400, seed, composition, kit: 'travel' });
      assert.ok(art.stats.blooms > 0, `seed ${seed} has planes`);
      assert.ok(outerPoints(art.scene.ops).every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
    }
  });
}

for (const material of MATERIAL_NAMES) {
  test(`travel kit paints in ${material}`, () => {
    const svg = flora({ width: 220, height: 220, seed: 4, material, kit: 'travel' }).toSVG();
    assert.ok(svg.includes('<path'));
    assert.ok(!svg.includes('NaN'));
  });
}

test('travel kit stays clear of excluded text', () => {
  const box = { x: 320, y: 40, width: 440, height: 720 };
  for (const seed of [1, 2, 3]) {
    const art = flora({ width: 800, height: 800, seed, composition: 'panel', exclude: [box], padding: 16, kit: 'travel' });
    const inside = outerPoints(art.scene.ops).filter(([x, y]) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height);
    assert.equal(inside.length, 0, `seed ${seed}: ${inside.length} points inside the keep-out`);
  }
});

test('a planted route grows travel pieces', () => {
  const art = flora({
    width: 400,
    height: 300,
    seed: 3,
    kit: 'travel',
    plant: { stems: [{ line: [[40, 260], [200, 150], [360, 60]], widths: [3, 1.5] }], blooms: [{ at: [360, 60], radius: 36, facing: -0.6 }] },
  });
  assert.equal(art.stats.blooms, 1);
  assert.ok(art.stats.elements > 3);
});

test('a travel route grows from its start in the animation', () => {
  const art = flora({ width: 400, height: 300, seed: 3, kit: 'travel', plant: { stems: [{ line: [[40, 150], [360, 150]], widths: [3, 3] }], blooms: [] } });
  const reach = (p: number): number => Math.max(...outerPoints(art.frame(p).ops).map(([x]) => x));
  assert.ok(reach(0.01) < 120, `early frame reaches x=${reach(0.01)}`);
  assert.ok(reach(1) > 300);
});

test('the boarding pass style uses the travel kit', () => {
  const style = flora({ width: 300, height: 300, seed: 2, style: 'boardingPass' }).toSVG();
  const direct = flora({ width: 300, height: 300, seed: 2, kit: 'travel', material: 'gouache', palette: 'boarding', surface: 'paper', density: 0.7, sway: 0.7 }).toSVG();
  assert.equal(style.replace(/fl[a-z0-9]+-/g, ''), direct.replace(/fl[a-z0-9]+-/g, ''));
});

test('kits get their own ids on a shared page', () => {
  const id = (s: string): string | undefined => s.match(/id="([a-z0-9]+-)/)?.[1];
  const a = flora({ width: 200, height: 200, seed: 1, material: 'watercolor' }).toSVG();
  const b = flora({ width: 200, height: 200, seed: 1, material: 'watercolor', kit: 'travel' }).toSVG();
  assert.ok(id(a) && id(b));
  assert.notEqual(id(a), id(b));
});

test('a caller kit can replace the heroes', () => {
  const base = botanyKit(['rose'], [], { variants: 3, detail: 1 });
  const dots: Kit = {
    ...base,
    name: 'dots',
    stem: (line, w0, w1) => [stemPart(line, w0, w1)],
    hero: (_r, c, R) => ({ parts: [{ kind: 'motif', role: 'body', ink: 'bloom', outline: circlePoly(c, R * 0.8, 20), axis: [c, [c[0], c[1] - R]], size: R * 2, variant: 0, shade: 0 }], anchor: [c[0], c[1] + R * 0.8] }),
  };
  const art = flora({ width: 300, height: 300, seed: 1, kit: dots });
  assert.ok(art.stats.blooms > 0);
  assert.ok(!art.toSVG().includes('NaN'));
});

test('an unknown kit fails with a clear message', () => {
  assert.throws(() => flora({ width: 10, height: 10, kit: 'nope' as never }), /unknown kit/);
});
