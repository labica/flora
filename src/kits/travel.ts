/**
 * Travel: the boarding-pass look (theme 14). Routes are dashed lines, the heroes are planes flying
 * off the end of a route, pins and clouds hang where leaves would, and the small change is
 * waypoints, sparkles and dotted contrails.
 */
import { TAU, angleDiff, circlePoly, clamp, lineLength, polar, resample, ribbon, transform } from '../core/geom.ts';
import type { Pt } from '../core/geom.ts';
import type { Rng } from '../core/rng.ts';
import type { Ink, Part, PartRole } from '../botany/part.ts';
import type { Kit, KitContext } from '../grow/kit.ts';

function motif(role: PartRole, ink: Ink, outline: Pt[], axis: readonly [Pt, Pt], size: number, variant = 0): Part {
  return { kind: 'motif', role, ink, outline, axis: [axis[0], axis[1]], size, variant, shade: 0 };
}

/** Cubic Bézier points after the start. */
function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number): Pt[] {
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

/** The plane icon of theme 14, centred, nose toward -y, about 19 units across and 19.5 long. */
const PLANE: readonly Pt[] = (() => {
  const raw: Pt[] = [
    [21, 15.5], [21, 13.5], [13.5, 9], [13.5, 3.5],
    ...cubic([13.5, 3.5], [13.5, 2.7], [12.8, 2], [12, 2], 4),
    ...cubic([12, 2], [11.2, 2], [10.5, 2.7], [10.5, 3.5], 4),
    [10.5, 9], [3, 13.5], [3, 15.5], [10.5, 13.2], [10.5, 18.5], [8.5, 20], [8.5, 21.5], [12, 20.5],
    [15.5, 21.5], [15.5, 20], [13.5, 18.5], [13.5, 13.2],
  ];
  return raw.map(([x, y]) => [x - 12, y - 12] as Pt);
})();
const NOSE: Pt = [0, -10];
const TAIL: Pt = [0, 9.5];

/** Runs of a line cut into dashes, `dash` long with `gap` between. */
function dashes(line: readonly Pt[], dash: number, gap: number): Pt[][] {
  const step = Math.max(0.5, dash / 4);
  const pts = resample(line, step);
  const period = dash + gap;
  const total = lineLength(line);
  const out: Pt[][] = [];
  let run: Pt[] = [];
  pts.forEach((p, i) => {
    const s = (i / (pts.length - 1)) * total;
    if (s % period <= dash) run.push(p);
    else {
      if (run.length > 1) out.push(run);
      run = [];
    }
  });
  if (run.length > 1) out.push(run);
  return out;
}

/** A flat-bottomed cloud of three puffs, `w` wide, centred at c. */
function cloud(r: Rng, c: Pt, w: number): Pt[] {
  const s = w / 2;
  const puffs = [
    { x: -0.5, y: 0.08, r: 0.36 + r.jit(0.05) },
    { x: -0.05, y: -0.14, r: 0.5 + r.jit(0.06) },
    { x: 0.48, y: 0.06, r: 0.38 + r.jit(0.05) },
  ];
  const out: Pt[] = [];
  const n = 36;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let far = 0;
    for (const q of puffs) {
      const b = dx * q.x + dy * q.y;
      const disc = b * b - (q.x * q.x + q.y * q.y) + q.r * q.r;
      if (disc >= 0) far = Math.max(far, b + Math.sqrt(disc));
    }
    out.push([c[0] + dx * far * s, c[1] + Math.min(dy * far, 0.26) * s]);
  }
  return out;
}

/** A map pin with its tip at `at`, body out along `dir`. */
function pin(at: Pt, dir: number, len: number, variant: number): Part[] {
  const pts: Pt[] = [];
  const n = 28;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    const x = (len * (1 - Math.cos(t))) / 2;
    const y = len * 0.34 * Math.sin(t) * Math.abs(Math.sin(t / 2)) ** 0.9;
    pts.push([x, y]);
  }
  const body = transform(pts, at[0], at[1], dir);
  const end = polar(at, dir, len);
  const eye = polar(at, dir, len * 0.66);
  return [
    motif('body', 'leaf', body, [end, at], len * 0.7, variant),
    motif('dot', 'heart', circlePoly(eye, len * 0.12, 12), [eye, eye], len * 0.24),
  ];
}

function star(c: Pt, rad: number, rot: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < 8; i++) out.push(polar(c, rot + (i / 8) * TAU, i % 2 ? rad * 0.28 : rad));
  return out;
}

/** One part painting many dots, as a floret cluster. */
function dotted(dots: readonly { c: Pt; r: number }[], ink: Ink): Part {
  const biggest = dots.reduce((a, b) => (b.r > a.r ? b : a));
  const first = dots[0]!.c;
  const last = dots[dots.length - 1]!.c;
  return {
    ...motif('dot', ink, circlePoly(biggest.c, biggest.r, 8), [first, last], biggest.r * 2),
    cluster: dots.map((d) => circlePoly(d.c, d.r, 8)),
  };
}

export function travelKit(c: KitContext): Kit {
  const variant = (r: Rng): number => r.int(0, Math.max(0, c.variants - 1));
  return {
    name: 'travel',
    stem(line, w0, w1) {
      const w = Math.max(0.5, (w0 + w1) * 0.36);
      const dash = Math.max(3, w * 7);
      return dashes(line, dash, Math.max(2.5, dash * 0.75)).map((d) =>
        motif('line', 'stem', ribbon(d, () => w), [d[0]!, d[d.length - 1]!], w * 2),
      );
    },
    hero(r, at, R, facing, choice) {
      const v = choice?.variant ?? variant(r);
      const rot = facing + Math.PI / 2 + r.jit(0.08);
      const s = (R * 2 * 0.95) / 19;
      const outline = transform(PLANE, at[0], at[1], rot, s);
      const [tail, nose] = transform([TAIL, NOSE], at[0], at[1], rot, s) as [Pt, Pt];
      return { parts: [{ ...motif('body', 'bloom', outline, [tail, nose], R * 2, v), sharp: true }], anchor: tail };
    },
    side(r, emblem = false) {
      const isPin = !emblem && r.chance(0.55);
      return (key, at, dir, size) => {
        const q = r.fork(key);
        // A pin stands up from the route with its tip on the line. The engine measured room along
        // `dir`, so a pin may only lean a little from it; where `dir` is far from upright, a cloud.
        const lean = angleDiff(dir, -Math.PI / 2);
        if (isPin && Math.abs(lean) < 0.8) return pin(at, dir + lean * 0.5, size * 0.62, variant(q));
        const w = size * 0.9;
        const centre = polar(at, dir, size * 0.5);
        return [motif('body', 'leaf', cloud(q, centre, w), [[centre[0], centre[1] + w * 0.2], [centre[0], centre[1] - w * 0.3]], w * 0.6)];
      };
    },
    spray(r, base, dir, size) {
      const n = r.int(3, 5);
      const parts: Part[] = [];
      for (let i = 0; i < n; i++) {
        const along = size * (0.3 + (0.6 * i) / Math.max(1, n - 1));
        const at = polar(base, dir + r.jit(0.5), along);
        const rad = size * clamp(0.16 - i * 0.02, 0.07, 0.16) * r.range(0.8, 1.15);
        parts.push({ ...motif('body', 'gold', star(at, rad, r.range(0, TAU / 4)), [at, polar(at, -Math.PI / 2, rad)], rad * 2), sharp: true });
      }
      return parts;
    },
    filler(r) {
      return {
        leaf: (at, dir, size) => {
          const w = size * 0.75;
          const centre = polar(at, dir, size * 0.55);
          return [motif('body', 'leaf', cloud(r, centre, w), [[centre[0], centre[1] + w * 0.2], [centre[0], centre[1] - w * 0.3]], w * 0.6)];
        },
        knob: (at, _dir, size) => [motif('dot', 'heart', circlePoly(at, Math.max(1.2, size * 0.3), 14), [at, at], size * 0.6)],
        curl: (at, dir, size) => {
          const turn = r.chance(0.5) ? 1 : -1;
          const dots: { c: Pt; r: number }[] = [];
          for (let i = 0; i < 6; i++) {
            const t = i / 5;
            const a = dir + turn * t * 2.4;
            dots.push({ c: polar(at, a, size * (0.25 + t * 0.7)), r: Math.max(0.6, size * 0.06 * (1 - t * 0.5)) });
          }
          return [dotted(dots, 'stem')];
        },
      };
    },
  };
}
