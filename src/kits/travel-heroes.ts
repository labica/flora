/**
 * Heroes of the travel kit, drawn in units of the hero radius R with y down. Upright heroes stand
 * on their anchor (the route arrives at their base); the plane turns to fly along its route.
 */
import { TAU, circlePoly, ribbon } from '../core/geom.ts';
import type { Pt } from '../core/geom.ts';
import type { Rng } from '../core/rng.ts';
import type { Ink, PartRole } from '../botany/part.ts';

export interface Shape {
  role: PartRole;
  ink: Ink;
  pts: Pt[];
  /** Base to tip; materials light a body from axis[0]. */
  axis: [Pt, Pt];
  size: number;
  sharp?: boolean;
}

export interface TravelHero {
  name: string;
  weight: number;
  /** False: the hero turns to point along its route. */
  upright: boolean;
  /** Where the route joins, in R units. */
  anchor: Pt;
  build(r: Rng): Shape[];
}

/** Cubic Bézier points after the start. */
export function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

/** A symmetric outline from its right half, listed top to bottom. */
function mirror(half: readonly Pt[]): Pt[] {
  const left = half.filter(([x]) => x !== 0).map(([x, y]) => [-x, y] as Pt).reverse();
  return [...half, ...left];
}

function rect(x0: number, y0: number, x1: number, y1: number): Pt[] {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

function roundRect(cx: number, cy: number, w: number, h: number, rad: number): Pt[] {
  const out: Pt[] = [];
  const corners: [number, number, number][] = [
    [cx + w / 2 - rad, cy - h / 2 + rad, -Math.PI / 2],
    [cx + w / 2 - rad, cy + h / 2 - rad, 0],
    [cx - w / 2 + rad, cy + h / 2 - rad, Math.PI / 2],
    [cx - w / 2 + rad, cy - h / 2 + rad, Math.PI],
  ];
  for (const [x, y, a0] of corners) for (let i = 0; i <= 4; i++) out.push([x + rad * Math.cos(a0 + (i / 4) * (Math.PI / 2)), y + rad * Math.sin(a0 + (i / 4) * (Math.PI / 2))]);
  return out;
}

const body = (ink: Ink, pts: Pt[], sharp = true): Shape => {
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [, y] of pts) {
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { role: 'body', ink, pts, axis: [[0, y0], [0, y1]], size: Math.max(0.2, y1 - y0) * 1.4, sharp };
};
const dot = (ink: Ink, c: Pt, rad: number): Shape => ({ role: 'dot', ink, pts: circlePoly(c, rad, 18), axis: [c, c], size: rad * 2 });
const stroke = (ink: Ink, path: Pt[], w: number): Shape => ({ role: 'line', ink, pts: ribbon(path, () => w), axis: [path[0]!, path[path.length - 1]!], size: w * 2 });

/** The plane icon of theme 14, drawn by the author: nose toward -y, about 1.9 R across. */
const PLANE: Pt[] = [
  [21, 15.5], [21, 13.5], [13.5, 9], [13.5, 3.5],
  ...cubic([13.5, 3.5], [13.5, 2.7], [12.8, 2], [12, 2], 4),
  ...cubic([12, 2], [11.2, 2], [10.5, 2.7], [10.5, 3.5], 4),
  [10.5, 9], [3, 13.5], [3, 15.5], [10.5, 13.2], [10.5, 18.5], [8.5, 20], [8.5, 21.5], [12, 20.5],
  [15.5, 21.5], [15.5, 20], [13.5, 18.5], [13.5, 13.2],
].map(([x, y]) => [(x! - 12) / 10, (y! - 12) / 10] as Pt);

export const HEROES: readonly TravelHero[] = [
  {
    name: 'plane',
    weight: 1.8,
    upright: false,
    anchor: [0, 0.95],
    build: () => [{ role: 'body', ink: 'bloom', pts: PLANE, axis: [[0, 0.95], [0, -1]], size: 2, sharp: true }],
  },
  // ---------------------------------------------------------------- landmarks
  {
    name: 'eiffel',
    weight: 0.9,
    upright: true,
    anchor: [0, 0.78],
    build: () => [
      body('bloom', mirror([[0.02, -0.96], [0.03, -0.72], [0.06, -0.72], [0.13, -0.26], [0.21, -0.26], [0.21, -0.21], [0.17, -0.21], [0.29, 0.24], [0.41, 0.24], [0.41, 0.3], [0.38, 0.34], [0.56, 0.78], [0.37, 0.78], [0.26, 0.55], [0.12, 0.47], [0, 0.45]])),
    ],
  },
  {
    name: 'pyramids',
    weight: 0.9,
    upright: true,
    anchor: [0.1, 0.7],
    build: () => [
      dot('heart', [0.58, -0.5], 0.14),
      body('bloom', [[-0.45, 0.02], [-0.05, 0.7], [-0.85, 0.7]]),
      body('bloom', [[0.15, -0.5], [0.85, 0.7], [-0.55, 0.7]]),
      body('stem', [[0.15, -0.5], [0.85, 0.7], [0.36, 0.7]]),
    ],
  },
  {
    name: 'fuji',
    weight: 0.9,
    upright: true,
    anchor: [0, 0.62],
    build: () => [
      dot('heart', [0.52, -0.52], 0.15),
      body('bloom', [[-0.9, 0.62], [-0.32, -0.22], [-0.13, -0.36], [0.13, -0.36], [0.32, -0.22], [0.9, 0.62]]),
      body('leaf', [[-0.32, -0.22], [-0.13, -0.36], [0.13, -0.36], [0.32, -0.22], [0.2, -0.1], [0.1, -0.18], [0, -0.08], [-0.1, -0.18], [-0.2, -0.1]]),
    ],
  },
  {
    name: 'torii',
    weight: 0.9,
    upright: true,
    anchor: [0, 0.72],
    build: () => [
      body('bloom', [[-0.52, -0.46], [-0.4, -0.46], [-0.38, 0.72], [-0.54, 0.72]]),
      body('bloom', [[0.4, -0.46], [0.52, -0.46], [0.54, 0.72], [0.38, 0.72]]),
      body('bloom', rect(-0.68, -0.3, 0.68, -0.2)),
      body('bloom', rect(-0.06, -0.48, 0.06, -0.3)),
      body('stem', [[-0.9, -0.66], [-0.6, -0.6], [0.6, -0.6], [0.9, -0.66], [0.8, -0.48], [-0.8, -0.48]]),
    ],
  },
  {
    name: 'clockTower',
    weight: 0.9,
    upright: true,
    anchor: [0, 0.78],
    build: () => [
      body('bloom', mirror([[0, -0.96], [0.06, -0.82], [0.3, -0.62], [0.36, -0.62], [0.36, -0.22], [0.28, -0.22], [0.28, 0.7], [0.36, 0.7], [0.36, 0.78], [0, 0.78]])),
      dot('heart', [0, -0.42], 0.18),
      body('stem', rect(-0.1, -0.05, -0.03, 0.35)),
      body('stem', rect(0.03, -0.05, 0.1, 0.35)),
      body('stem', rect(-0.08, 0.52, 0.08, 0.78)),
    ],
  },
  {
    name: 'namdaemun',
    weight: 0.9,
    upright: true,
    anchor: [0, 0.7],
    build: () => [
      body('stem', [[-0.7, 0.18], [0.7, 0.18], [0.8, 0.7], [-0.8, 0.7]]),
      body('leaf', [[-0.14, 0.7], [-0.14, 0.42], ...cubic([-0.14, 0.42], [-0.14, 0.26], [0.14, 0.26], [0.14, 0.42], 6), [0.14, 0.7]]),
      body('bloom', rect(-0.5, -0.1, 0.5, 0.18)),
      body('stem', mirror([[0, -0.22], [0.55, -0.22], [0.92, -0.14], [0.86, -0.04], [0.5, -0.1], [0, -0.1]])),
      body('bloom', rect(-0.36, -0.38, 0.36, -0.22)),
      body('stem', mirror([[0, -0.58], [0.42, -0.58], [0.78, -0.46], [0.72, -0.36], [0.38, -0.4], [0, -0.4]])),
    ],
  },
  {
    name: 'operaHouse',
    weight: 0.9,
    upright: true,
    anchor: [0, 0.7],
    build: () => {
      // A shell: up from its left foot in a long curve to the tip, then nearly straight down.
      const sail = (x0: number, x1: number, tip: Pt): Pt[] => [
        [x0, 0.48],
        ...cubic([x0, 0.48], [x0 - 0.05, 0.05], [tip[0] - 0.25, tip[1] + 0.02], tip, 10),
        ...cubic(tip, [tip[0] + 0.02, tip[1] + 0.3], [x1 - 0.02, 0.3], [x1, 0.48], 8),
      ];
      return [
        body('stem', rect(-0.88, 0.48, 0.88, 0.7)),
        body('bloom', sail(-0.75, -0.25, [-0.1, -0.2])),
        body('bloom', sail(-0.35, 0.2, [0.32, -0.48])),
        body('bloom', sail(0.15, 0.65, [0.78, -0.08])),
      ];
    },
  },
  // ---------------------------------------------------------------- things travellers carry and see
  {
    name: 'balloon',
    weight: 0.8,
    upright: true,
    anchor: [0, 0.72],
    build: () => {
      const env: Pt[] = [];
      for (let i = 0; i <= 24; i++) {
        const a = ((125 + (i / 24) * 290) * Math.PI) / 180;
        env.push([0.6 * Math.cos(a), -0.32 + 0.6 * Math.sin(a)]);
      }
      env.push([0.17, 0.36], [-0.17, 0.36]);
      const gore = (side: number): Pt[] => {
        const out: Pt[] = [];
        for (let i = 0; i <= 12; i++) {
          const f = -Math.PI / 2 + (i / 12) * (Math.PI / 2 + 1.15);
          out.push([side * 0.3 * Math.cos(f), -0.32 + 0.6 * Math.sin(f)]);
        }
        return out;
      };
      return [
        body('bloom', env, false),
        stroke('heart', gore(-1), 0.022),
        stroke('heart', gore(1), 0.022),
        stroke('stem', [[-0.17, 0.36], [-0.1, 0.56]], 0.012),
        stroke('stem', [[0.17, 0.36], [0.1, 0.56]], 0.012),
        body('leaf', roundRect(0, 0.64, 0.26, 0.16, 0.03)),
      ];
    },
  },
  {
    name: 'suitcase',
    weight: 0.8,
    upright: true,
    anchor: [0, 0.5],
    build: () => [
      stroke('stem', [[-0.18, -0.32], [-0.18, -0.48], [0.18, -0.48], [0.18, -0.32]], 0.035),
      body('bloom', roundRect(0, 0.08, 1.2, 0.82, 0.12)),
      body('leaf', rect(-0.34, -0.33, -0.25, 0.49)),
      body('leaf', rect(0.25, -0.33, 0.34, 0.49)),
      dot('heart', [0.02, 0.14], 0.13),
    ],
  },
  {
    name: 'camera',
    weight: 0.8,
    upright: true,
    anchor: [0, 0.38],
    build: () => [
      body('stem', roundRect(-0.25, -0.34, 0.36, 0.18, 0.04)),
      body('bloom', roundRect(0, 0.02, 1.2, 0.72, 0.1)),
      body('leaf', circlePoly([0.05, 0.04], 0.3, 24), false),
      dot('stem', [0.05, 0.04], 0.17),
      dot('heart', [0.0, -0.02], 0.05),
      dot('gold', [0.42, -0.2], 0.06),
    ],
  },
  {
    name: 'compass',
    weight: 0.8,
    upright: true,
    anchor: [0, 0.62],
    build: () => {
      const needle: Pt[] = [];
      for (let i = 0; i < 8; i++) needle.push([Math.cos(-Math.PI / 2 + (i / 8) * TAU) * (i % 2 ? 0.12 : 0.5), Math.sin(-Math.PI / 2 + (i / 8) * TAU) * (i % 2 ? 0.12 : 0.5)]);
      const ring = circlePoly([0, 0], 0.6, 32);
      return [
        body('heart', circlePoly([0, 0], 0.6, 32), false),
        stroke('stem', [...ring, ring[0]!], 0.045),
        { ...body('bloom', needle), axis: [[0, 0.5], [0, -0.5]] },
        dot('stem', [0, 0], 0.06),
      ];
    },
  },
  {
    name: 'stamp',
    weight: 0.8,
    upright: true,
    anchor: [0, 0.56],
    build: () => {
      // Perforated edge: a notch every tenth of R.
      const edge: Pt[] = [];
      const run = (a: Pt, b: Pt): void => {
        const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1);
        for (let i = 0; i < n; i++) {
          const t = i / n;
          const p: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          if (i % 2) {
            const nx = -(b[1] - a[1]);
            const ny = b[0] - a[0];
            const l = Math.hypot(nx, ny);
            edge.push([p[0] + (nx / l) * 0.035, p[1] + (ny / l) * 0.035]);
          } else edge.push(p);
        }
      };
      run([-0.45, -0.56], [0.45, -0.56]);
      run([0.45, -0.56], [0.45, 0.56]);
      run([0.45, 0.56], [-0.45, 0.56]);
      run([-0.45, 0.56], [-0.45, -0.56]);
      return [
        body('gold', edge),
        body('bloom', rect(-0.33, -0.44, 0.33, 0.44)),
        dot('heart', [0.12, -0.18], 0.1),
        body('leaf', [[-0.33, 0.44], [-0.08, 0.02], [0.06, 0.2], [0.16, 0.08], [0.33, 0.3], [0.33, 0.44]]),
      ];
    },
  },
];
