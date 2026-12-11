/**
 * Flow: brush strokes instead of growth. A direction field covers the region — a drift along it
 * plus a few eddies that turn into rings — and short straight dabs are laid along the field, big
 * ones first and small bright ones last (the Impasto look of theme 05, after Hausner 2001 and the
 * coarse-to-fine order of Hertzmann 1998). Nothing grows from stems; the dabs fill the region.
 */
import type { Ink, Part } from '../botany/part.ts';
import { clamp } from '../core/geom.ts';
import type { Pt } from '../core/geom.ts';
import type { Rng } from '../core/rng.ts';
import { LAYER } from '../grow/engine.ts';
import type { Element, Growth } from '../grow/engine.ts';
import { Field } from '../grow/field.ts';
import type { FieldOptions } from '../grow/field.ts';
import type { Region } from '../grow/region.ts';

export interface FlowOptions {
  region: Region;
  rng: Rng;
  /** Design scale in pixels; dabs are about a third of it. */
  unit: number;
  /** 0 airy to 1 full. */
  density: number;
  /** 0 to 1; lower lays fewer dabs. */
  detail: number;
  /** Number of bloom inks in the palette. */
  variants: number;
  /** Tiles repeat across their edges, so the field must too. */
  wrap?: FieldOptions;
  /** Points no dab may touch, such as text. */
  forbid?: (x: number, y: number) => boolean;
  /** Share of the height, from the bottom, painted as a field of upright strokes like wheat. */
  ground?: number;
}

interface Eddy {
  x: number;
  y: number;
  r: number;
  spin: number;
}

/** Coarse to fine: size and spacing relative to the base dab, the share kept, and the tone range. */
const COATS = [
  { size: 1.45, gap: 0.75, keep: 1, tone: [0.26, 0.42] },
  { size: 1, gap: 0.62, keep: 1, tone: [0.36, 0.56] },
  { size: 0.7, gap: 0.8, keep: 0.4, tone: [0.56, 0.76] },
] as const;

/** Wheat is mostly ochre, with gold and a few bright stalks. */
const WHEAT: readonly Ink[] = ['stem', 'stem', 'gold', 'gold', 'heart'];

export function flow(o: FlowOptions): Growth {
  const { region, rng, unit } = o;
  const [x0, y0, x1, y1] = region.bounds;
  const W = Math.max(1, x1 - x0);
  const H = Math.max(1, y1 - y0);
  const wrapX = !!o.wrap?.wrapX;
  const wrapY = !!o.wrap?.wrapY;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const wx = (dx: number): number => (wrapX ? dx - W * Math.round(dx / W) : dx);
  const wy = (dy: number): number => (wrapY ? dy - H * Math.round(dy / H) : dy);
  const home = (x: number, y: number): Pt => [wrapX ? x0 + ((((x - x0) % W) + W) % W) : x, wrapY ? y0 + ((((y - y0) % H) + H) % H) : y];
  const inside = (x: number, y: number): boolean => {
    const [hx, hy] = home(x, y);
    return region.contains(hx, hy) && !o.forbid?.(hx, hy);
  };

  // The drift: a ring-shaped region (a frame, a page around text) circles its middle; anything
  // else runs along its longer side. A slow wave bends it either way.
  const ring = !region.contains(cx, cy);
  const axis = W >= H ? 0 : Math.PI / 2;
  const bend = waves(rng.fork('bend'), W, H, unit * 2.4, wrapX, wrapY);
  const hue = waves(rng.fork('hue'), W, H, unit * 1.8, wrapX, wrapY);
  const tint = waves(rng.fork('tint'), W, H, unit * 1.1, wrapX, wrapY);
  // The ground: below a wavering horizon the strokes stand up, leaning a little, like wheat.
  // Nothing here draws from the rng unless a ground is asked for, so other output is unchanged.
  const ground = clamp(o.ground ?? 0, 0, 0.8);
  const swell = ground > 0 ? waves(rng.fork('ground'), W, H, unit * 2, wrapX, false) : undefined;
  const inField = (x: number, y: number): boolean => !!swell && y > y1 - ground * H + swell(x, 0) * unit * 0.25;
  // Suns stay in the sky, clear of the horizon.
  const sky = swell ? (x: number, y: number): boolean => inside(x, y) && !inField(x, y + unit * 1.6) : inside;
  const eddies = placeEddies(rng.fork('eddies'), region, sky, unit, W, H);

  const direction = (x: number, y: number): number => {
    if (inField(x, y)) return -Math.PI / 2 + bend(x, y) * 0.3;
    const base = (ring ? Math.atan2(y - cy, x - cx) + Math.PI / 2 : axis) + bend(x, y) * 0.55;
    let vx = Math.cos(base);
    let vy = Math.sin(base);
    for (const e of eddies) {
      const dx = wx(x - e.x);
      const dy = wy(y - e.y);
      const d = Math.hypot(dx, dy) || 1e-6;
      const k = 3 * Math.exp(-((d / (e.r * 1.6)) ** 2));
      vx += (k * -dy * e.spin) / d;
      vy += (k * dx * e.spin) / d;
    }
    return Math.atan2(vy, vx);
  };

  // Colour by place: an eddy is a sun (a bright core, then rings), the rest is sky in the bloom
  // inks with patches of field in leaf and stem.
  const L = unit * 0.34;
  const inkAt = (x: number, y: number): { ink: Ink; variant: number } => {
    for (const e of eddies) {
      const d = Math.hypot(wx(x - e.x), wy(y - e.y));
      if (d < e.r * 0.45) return { ink: 'heart', variant: 0 };
      if (d < e.r * 1.05) return { ink: Math.floor(d / (L * 0.8)) % 2 ? 'gold' : 'heart', variant: 0 };
    }
    const h = hue(x, y);
    if (h > 0.42) return { ink: tint(x, y) > 0 ? 'leaf' : 'stem', variant: 0 };
    const v = clamp(Math.floor(((tint(x, y) + 1) / 2) * o.variants), 0, Math.max(0, o.variants - 1));
    return { ink: 'bloom', variant: v };
  };

  const cell = clamp(unit / 7, Math.max(1, Math.max(W, H) / 360), Math.max(Math.min(W, H) / 12, 2));
  const field = new Field(region, cell, o.wrap);
  const elements: Element[] = [];
  const amount = Math.sqrt(clamp(o.density, 0.2, 2) * clamp(o.detail, 0.25, 1));
  let born = 0;
  COATS.forEach((coat, layer) => {
    const r = rng.fork(`coat${layer}`);
    const len = L * coat.size;
    const gap = (len * coat.gap) / amount;
    const coatDabs: { part: Part; at: Pt; key: number }[] = [];
    for (let y = y0 + gap / 2; y < y1; y += gap) {
      for (let x = x0 + gap / 2; x < x1; x += gap) {
        const px = x + r.jit(gap * 0.45);
        const py = y + r.jit(gap * 0.45);
        if (!r.chance(coat.keep) || !inside(px, py)) continue;
        const a = direction(px, py) + r.jit(0.14);
        const wheat = inField(px, py);
        // Wheat stalks are a little longer and thinner than sky strokes.
        const l = len * r.range(0.75, 1.25) * (wheat ? 1.3 : 1);
        const hw = (l * 0.13 * r.range(0.85, 1.15)) / (wheat ? 1.5 : 1);
        const bow = l * r.jit(0.06);
        const { ink, variant } = wheat ? { ink: r.pick(WHEAT), variant: 0 } : inkAt(px, py);
        // Suns are lit: their yellows sit high on the ramp, where darkening would turn them to mud.
        const lift = ink === 'heart' ? 0.12 : ink === 'gold' ? 0.05 : 0;
        const tone = Math.min(0.9, r.range(coat.tone[0], coat.tone[1]) + lift);
        const part = dab([px, py], a, l, hw, bow, ink, variant, tone);
        // The whole edge, sampled no more than a pixel apart, and a copy pushed a little outward
        // (for the smooth curve drawn through the outline) must be inside. An edge cutting across
        // the corner of a keep-out box puts some of the pushed copy inside the box, so it is caught.
        const edge = part.outline;
        const probes: Pt[] = edge.flatMap((q, i) => {
          const n = edge[(i + 1) % edge.length]!;
          const steps = Math.max(1, Math.ceil(Math.hypot(n[0] - q[0], n[1] - q[1])));
          return Array.from({ length: steps }, (_, s) => [q[0] + ((n[0] - q[0]) * s) / steps, q[1] + ((n[1] - q[1]) * s) / steps] as Pt);
        });
        // Both the point and its pushed copy: pushing alone can step past a box's corner.
        if (!probes.every(([qx, qy]) => inside(qx, qy) && inside(px + (qx - px) * 1.12, py + (qy - py) * 1.12))) continue;
        // And the inside, a pixel apart, for a keep-out smaller than the dab.
        if (!filled(part, inside)) continue;
        const [tail] = part.axis;
        // The animation sweeps across the region rather than popping at random.
        const key = ((px - x0) / W) * 0.7 + ((py - y0) / H) * 0.3 + r.jit(0.06);
        coatDabs.push({ part, at: tail, key });
      }
    }
    coatDabs.sort((p, q) => p.key - q.key);
    for (const d of coatDabs) {
      const [tail, head] = d.part.axis;
      field.stampLine([tail, head], d.part.size * 0.13, cell);
      elements.push({ id: elements.length, type: 'dab', layer: LAYER.leaf, parts: [d.part], born: born++, parent: -1, origin: d.at });
    }
  });
  return { elements, field };
}

/** True when every point of the dab's body, on lines a pixel apart along its length, is inside. */
function filled(part: Part, inside: (x: number, y: number) => boolean): boolean {
  const [tail, head] = part.axis;
  const hw = part.widths?.[0] ?? 0;
  const l = Math.hypot(head[0] - tail[0], head[1] - tail[1]);
  const dx = (head[0] - tail[0]) / (l || 1);
  const dy = (head[1] - tail[1]) / (l || 1);
  const across = Math.ceil(hw);
  for (let s = -across; s <= across; s++) {
    const off = (s / Math.max(1, across)) * hw;
    for (let t = -hw; t <= l + hw; t += 1) {
      if (!inside(tail[0] + dx * t - dy * off, tail[1] + dy * t + dx * off)) return false;
    }
  }
  return true;
}

/** A short straight stroke with round ends, centred on `at`. */
function dab(at: Pt, a: number, l: number, hw: number, bow: number, ink: Ink, variant: number, tone: number): Part {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const nx = -dy;
  const ny = dx;
  const tail: Pt = [at[0] - (dx * l) / 2, at[1] - (dy * l) / 2];
  const head: Pt = [at[0] + (dx * l) / 2, at[1] + (dy * l) / 2];
  const mid: Pt = [at[0] + nx * bow, at[1] + ny * bow];
  const side = (p: Pt, s: number): Pt => [p[0] + nx * hw * s, p[1] + ny * hw * s];
  const outline: Pt[] = [
    [tail[0] - dx * hw, tail[1] - dy * hw],
    side(tail, 1),
    side(mid, 1),
    side(head, 1),
    [head[0] + dx * hw, head[1] + dy * hw],
    side(head, -1),
    side(mid, -1),
    side(tail, -1),
  ];
  // Materials tone a line part from 0.16 by its shade; this lands it on `tone`.
  const shade = (0.16 - tone) / 0.14;
  return { kind: 'motif', role: 'line', ink, variant, shade, outline, axis: [tail, head], size: l, rib: [tail, mid, head], widths: [hw, hw] };
}

/** A slow wave in -1..1. With wrapping, its periods divide the region so it tiles. */
function waves(r: Rng, W: number, H: number, scale: number, wrapX: boolean, wrapY: boolean): (x: number, y: number) => number {
  const terms = [0, 1, 2].map(() => {
    const t = r.range(0, Math.PI * 2);
    const f = r.range(0.7, 1.4) / scale;
    let kx = Math.cos(t) * f;
    let ky = Math.sin(t) * f;
    if (wrapX) kx = (Math.round((kx * W) / (Math.PI * 2)) * Math.PI * 2) / W;
    if (wrapY) ky = (Math.round((ky * H) / (Math.PI * 2)) * Math.PI * 2) / H;
    return { kx, ky, ph: r.range(0, Math.PI * 2) };
  });
  return (x, y) => terms.reduce((s, w) => s + Math.sin(w.kx * x + w.ky * y + w.ph), 0) / terms.length;
}

/** Eddies sit inside the region, apart from each other; one for a small region, a few for a big one. */
function placeEddies(r: Rng, region: Region, inside: (x: number, y: number) => boolean, unit: number, W: number, H: number): Eddy[] {
  const [x0, y0] = region.bounds;
  const want = clamp(Math.round((W * H) / (unit * unit * 16)), 1, 4);
  const out: Eddy[] = [];
  for (let tries = 0; tries < 40 && out.length < want; tries++) {
    const radius = Math.min(unit * r.range(0.9, 1.5), Math.min(W, H) * 0.45);
    const x = x0 + r.range(0, W);
    const y = y0 + r.range(0, H);
    if (!inside(x, y)) continue;
    if (out.some((e) => Math.hypot(e.x - x, e.y - y) < (e.r + radius) * 1.2)) continue;
    out.push({ x, y, r: radius, spin: r.chance(0.5) ? 1 : -1 });
  }
  return out;
}
