/**
 * Adaptive clip art (Wong, Zongker & Salesin, 1998).
 *
 * Elements carry simple proxies. Rules run one at a time. Each iteration finds the largest empty
 * circle next to the design and tries the nearest elements in order; failure puts the circle on an
 * exclude list until something changes nearby. The phases (structure, hero blooms, foliage, sprays,
 * fillers) are the paper's state preconditions, and they give the hierarchy it asks for.
 *
 * Branches join tangentially and arrive along the motif's axis, which is what the paper calls
 * intention. From florilegium comes the motif table of size, weight and limit; from tikz-flora the
 * idea that space left in text can be filled by the same loop.
 */
import { TAU, angleDiff, clamp, dist, hermite, lerp, polar } from '../core/geom.ts';
import type { Pt } from '../core/geom.ts';
import { noise1 } from '../core/rng.ts';
import type { Rng } from '../core/rng.ts';
import type { Part } from '../botany/part.ts';
import { Field } from './field.ts';
import type { Circle, FieldOptions } from './field.ts';
import type { Kit } from './kit.ts';
import type { Region } from './region.ts';

/** Paint order, back to front. */
export const LAYER = { ghost: 0, stem: 1, leaf: 2, spray: 3, bloom: 4 } as const;

export interface Element {
  id: number;
  /** `dab` is a brush stroke (flow generator); `band` a layer of sea and `wave` a crest or foam on it (band generator). */
  type: 'stem' | 'leaf' | 'bloom' | 'spray' | 'bud' | 'tendril' | 'dab' | 'band' | 'wave';
  layer: number;
  parts: Part[];
  /** Growth order; 0 first. The animation replays it. */
  born: number;
  /** Elements this one grew from, for the animation. */
  parent: number;
  /** Where it opens from. */
  origin: Pt;
  /** A stem's centre line, whatever its kit draws along it. */
  line?: readonly Pt[];
  /** A stem's half-width at the start and end of `line`. */
  widths?: readonly [number, number];
}

export interface Seed {
  at: Pt;
  /** Initial direction in radians. */
  heading: number;
  /** Length of this main stem as a share of the region's size. */
  length?: number;
  /** A flower pre-placed at the end of this stem. */
  crown?: boolean;
}

/** A stem the caller has already routed, such as a branch of a diagram. */
export interface PlantedStem {
  line: readonly Pt[];
  /** Half-width at the start and the end. */
  widths: readonly [number, number];
}

/** A flower the caller has already placed. */
export interface PlantedBloom {
  at: Pt;
  radius: number;
  /** Direction the flower faces, in radians. */
  facing: number;
  /** Index into `flowers`; picked by the seed when left out. */
  flower?: number;
  /** Palette bloom ink; picked by the seed when left out. */
  variant?: number;
}

/** A plant whose structure is given: only leaves, sprays and small fillers are grown. */
export interface Planted {
  stems: readonly PlantedStem[];
  blooms: readonly PlantedBloom[];
}

export interface GrowOptions {
  region: Region;
  /** Stems and blooms placed by the caller. When given, `seeds` are ignored and no hero blooms grow. */
  planted?: Planted;
  seeds: readonly Seed[];
  rng: Rng;
  /** What grows: botany by default. */
  kit: Kit;
  /** Scale of the largest flower in pixels. */
  unit: number;
  /** 0 airy to 1 full, can exceed 1. */
  density: number;
  /** 1 stems meander, 0 stems run straight. */
  sway: number;
  wrap?: FieldOptions;
  /** Leaf size relative to `unit`. */
  leafScale?: number;
  tendrils?: boolean;
  /** Skip the structure: blooms float free of stems, as in a scattered pattern. */
  scattered?: boolean;
  /** Points no geometry may touch, such as text. Elements that would are not placed. */
  forbid?: (x: number, y: number) => boolean;
  /** One bloom and two leaves, nothing grown. */
  emblem?: boolean;
  detail?: number;
}

export interface Growth {
  elements: Element[];
  field: Field;
}

interface StemPoint {
  p: Pt;
  tangent: number;
  width: number;
  element: number;
  /** Distance from the stem's start; later branches avoid the same node. */
  used: number;
}

/**
 * Stem points bucketed on a square grid, so the nearest stem or the stems within reach are found
 * without scanning them all. Queries give exactly what a scan in insertion order would: the same
 * distances, ties to the earlier point, and candidates in insertion order. Where a query would
 * visit more cells than there are points, it scans instead.
 */
class StemIndex {
  private readonly size: number;
  private readonly cells = new Map<number, number[]>();
  private i0 = Infinity;
  private i1 = -Infinity;
  private j0 = Infinity;
  private j1 = -Infinity;
  constructor(size: number) {
    this.size = size;
  }

  private static key(i: number, j: number): number {
    return (i + 1048576) * 2097152 + (j + 1048576);
  }

  add(p: Pt, index: number): void {
    const i = Math.floor(p[0] / this.size);
    const j = Math.floor(p[1] / this.size);
    if (!Number.isFinite(i) || !Number.isFinite(j) || Math.abs(i) >= 1048576 || Math.abs(j) >= 1048576) {
      // Unplaceable: make every query scan.
      this.i0 = -Infinity;
      return;
    }
    const k = StemIndex.key(i, j);
    const bucket = this.cells.get(k);
    if (bucket) bucket.push(index);
    else this.cells.set(k, [index]);
    if (i < this.i0) this.i0 = i;
    if (i > this.i1) this.i1 = i;
    if (j < this.j0) this.j0 = j;
    if (j > this.j1) this.j1 = j;
  }

  /** Index of the nearest point (first of equals), or -1 to say: scan. */
  nearest(c: Pt, pts: readonly StemPoint[]): number {
    if (!Number.isFinite(this.i0)) return -1;
    const G = this.size;
    const ci = Math.floor(c[0] / G);
    const cj = Math.floor(c[1] / G);
    if (!Number.isFinite(ci) || !Number.isFinite(cj)) return -1;
    const maxK = Math.max(ci - this.i0, this.i1 - ci, cj - this.j0, this.j1 - cj);
    let best = -1;
    let bd = Infinity;
    let visited = 0;
    for (let k = 0; k <= maxK; k++) {
      // Every point k cells out lies at least (k - 1) cells away.
      if (k >= 2 && (k - 1) * G > bd * (1 + 1e-9) + 1e-9) break;
      visited += k === 0 ? 1 : 8 * k;
      if (visited > pts.length + 64) return -1;
      for (let j = cj - k; j <= cj + k; j++) {
        const edge = j === cj - k || j === cj + k;
        for (let i = ci - k; i <= ci + k; i += edge || k === 0 ? 1 : 2 * k) {
          const bucket = this.cells.get(StemIndex.key(i, j));
          if (!bucket) continue;
          for (const idx of bucket) {
            const d = dist(pts[idx]!.p, c);
            if (d < bd || (d === bd && idx < best)) {
              bd = d;
              best = idx;
            }
          }
        }
      }
    }
    return best;
  }

  /** Indices of every point that may lie within `R`, in insertion order; undefined to say: scan. */
  within(c: Pt, R: number, count: number): number[] | undefined {
    if (!Number.isFinite(this.i0) || !(R < Infinity)) return undefined;
    const G = this.size;
    const a0 = Math.max(this.i0, Math.floor((c[0] - R) / G));
    const a1 = Math.min(this.i1, Math.floor((c[0] + R) / G));
    const b0 = Math.max(this.j0, Math.floor((c[1] - R) / G));
    const b1 = Math.min(this.j1, Math.floor((c[1] + R) / G));
    if (!(a1 >= a0 && b1 >= b0)) return Number.isFinite(a0 + a1 + b0 + b1) ? [] : undefined;
    if ((a1 - a0 + 1) * (b1 - b0 + 1) > count + 64) return undefined;
    const out: number[] = [];
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
      const bucket = this.cells.get(StemIndex.key(i, j));
      if (bucket) for (const idx of bucket) out.push(idx);
    }
    return out.sort((x, y) => x - y);
  }
}

class Grower {
  readonly o: GrowOptions;
  readonly field: Field;
  readonly rng: Rng;
  readonly elements: Element[] = [];
  readonly stems: StemPoint[] = [];
  private readonly stemIndex: StemIndex;
  readonly excluded: Circle[] = [];
  readonly kit: Kit;
  readonly reachLimit: number;
  private born = 0;

  constructor(o: GrowOptions) {
    this.o = o;
    this.rng = o.rng;
    const [x0, y0, x1, y1] = o.region.bounds;
    const short = Math.min(x1 - x0, y1 - y0);
    const long = Math.max(x1 - x0, y1 - y0);
    // Resolution follows the design scale, not the output size.
    const cell = clamp(o.unit / 7, Math.max(1, long / 360), Math.max(short / 12, 2));
    this.field = new Field(o.region, cell, o.wrap);
    this.kit = o.kit;
    o.kit.reset?.();
    this.reachLimit = o.unit * 3.2;
    this.stemIndex = new StemIndex(Math.max(1, o.unit));
  }

  /** True when no part reaches a forbidden point. */
  clear(parts: readonly Part[]): boolean {
    const forbid = this.o.forbid;
    if (!forbid) return true;
    return parts.every((p) => p.outline.every(([x, y]) => !forbid(x, y)) && (p.cluster ?? []).every((c) => c.every(([x, y]) => !forbid(x, y))));
  }

  /** The nearest open point to a seed, which may have landed on an excluded box. */
  settle(at: Pt): Pt | null {
    const { field, o } = this;
    if (field.at(at[0], at[1]) > o.unit * 0.1) return at;
    const step = field.cell;
    for (let r = step; r < o.unit * 8; r += step) {
      for (let k = 0; k < 24; k++) {
        const q = polar(at, (k / 24) * TAU, r);
        if (field.at(q[0], q[1]) > o.unit * 0.2) return q;
      }
    }
    return null;
  }

  add(type: Element['type'], layer: number, parts: Part[], origin: Pt, parent: number): Element {
    const e: Element = { id: this.elements.length, type, layer, parts, born: this.born++, parent, origin };
    this.elements.push(e);
    return e;
  }

  addStem(line: readonly Pt[], w0: number, w1: number, parent: number): Element {
    const e = this.add('stem', LAYER.stem, this.kit.stem(line, w0, w1), line[0]!, parent);
    e.line = line;
    e.widths = [w0, w1];
    return e;
  }

  addStemPoints(line: readonly Pt[], w0: number, w1: number, element: number): void {
    const n = line.length;
    let last: Pt | null = null;
    const gap = this.field.cell;
    for (let i = 0; i < n; i++) {
      const p = line[i]!;
      if (last && dist(p, last) < gap) continue;
      last = p;
      const a = line[Math.max(0, i - 1)]!;
      const b = line[Math.min(n - 1, i + 1)]!;
      this.stemIndex.add(p, this.stems.length);
      this.stems.push({ p, tangent: Math.atan2(b[1] - a[1], b[0] - a[0]), width: lerp(w0, w1, i / Math.max(1, n - 1)), element, used: 0 });
      this.field.markReach(p, this.reachLimit);
    }
  }

  /** A main stem: follows the region's skeleton by climbing the free-space field, and meanders. */
  mainStem(seed: Seed, index: number): void {
    const { field, o } = this;
    const r = this.rng.fork(`stem${index}`);
    const [x0, y0, x1, y1] = o.region.bounds;
    const size = Math.max(x1 - x0, y1 - y0);
    const maxLen = (seed.length ?? 1) * size;
    const step = Math.max(o.unit * 0.11, field.cell * 0.8);
    const wander = noise1(r.fork('w'), 3);
    const start = this.settle(seed.at);
    if (!start) return;
    const pts: Pt[] = [start];
    let heading = seed.heading;
    const home = seed.heading;
    let p = start;
    let len = 0;
    let phase = r.range(0, TAU);
    const flip = r.chance(0.5) ? 1 : -1;
    const margin = o.unit * 0.26;
    while (len < maxLen) {
      const free = Math.max(field.at(p[0], p[1]), 0);
      // The meander's period grows with the local width, so it fits the panel (paper, 2.1.3).
      const period = clamp(free * 5, o.unit * 3, o.unit * 9);
      phase += (step / period) * TAU;
      const meander = home + flip * Math.sin(phase) * 0.62 * o.sway + wander(len / (o.unit * 3)) * 0.25 * o.sway;
      const g = field.gradient(p[0], p[1], field.cell * 2.5);
      const wall = 1 - clamp(free / (o.unit * 0.9), 0, 1);
      const inward = Math.hypot(g[0], g[1]) > 0 ? Math.atan2(g[1], g[0]) : heading;
      const target = meander + angleDiff(meander, inward) * wall * 0.85;
      heading += clamp(angleDiff(heading, target), -0.24, 0.24);
      const q = polar(p, heading, step);
      if (field.at(q[0], q[1]) < margin * (len < o.unit ? 0 : 1)) {
        if (len > 2 * o.unit) break;
      }
      if (field.at(q[0], q[1]) < 0 || o.forbid?.(q[0], q[1])) break;
      pts.push(q);
      p = q;
      len += step;
    }
    if (pts.length < 4) return;
    const w0 = o.unit * 0.05;
    const w1 = o.unit * 0.012;
    const e = this.addStem(pts, w0, w1, -1);
    this.addStemPoints(pts, w0, w1, e.id);
    field.stampLine(pts, o.unit * 0.09);
    if (seed.crown) this.bloomAt(pts[pts.length - 1]!, heading, o.unit, e.id);
  }

  bloomAt(c: Pt, facing: number, R: number, parent: number): Pt {
    const r = this.rng.fork(`b${this.elements.length}`);
    const built = this.kit.hero(r, c, R, facing);
    this.add('bloom', LAYER.bloom, built.parts, c, parent);
    this.field.stampDisc(c[0], c[1], R, 0.92);
    return built.anchor;
  }

  /** Joins a point to the nearest stem with a curve that leaves along the stem. */
  branchTo(target: Pt, arrive: number, reachMax: number): { line: Pt[]; from: StemPoint } | null {
    const { o, field } = this;
    // Only stems within reach survive the filter, so the rest need not be measured; the candidates
    // keep insertion order, so the stable sort ranks them as before.
    const idx = this.stemIndex.within(target, reachMax, this.stems.length);
    const pool = idx ? idx.map((i) => this.stems[i]!) : this.stems;
    const near = pool
      .map((s) => ({ s, d: dist(s.p, target) }))
      .filter((c) => c.d > o.unit * 0.14 && c.d < reachMax)
      .sort((a, b) => a.d + a.s.used * o.unit - b.d - b.s.used * o.unit)
      .slice(0, 6);
    for (const { s, d } of near) {
      const toward = Math.atan2(target[1] - s.p[1], target[0] - s.p[0]);
      // Leave forwards along the stem, on whichever side faces the target.
      const off = angleDiff(s.tangent, toward);
      if (Math.abs(off) > 2.3) continue;
      const leave = s.tangent + clamp(off, -0.55, 0.55);
      const h = d * 1.1;
      const line = hermite(s.p, polar([0, 0], leave, h), target, polar([0, 0], arrive, h * 0.75), 22);
      let blocked = 0;
      for (let i = 4; i < line.length - 2; i++) {
        const q = line[i]!;
        if (field.at(q[0], q[1]) < -o.unit * 0.04) blocked++;
      }
      if (blocked > 3 || (o.forbid && line.some(([x, y]) => o.forbid!(x, y)))) continue;
      s.used++;
      return { line, from: s };
    }
    return null;
  }

  /** Commits a branch and returns its element id. */
  commitBranch(b: { line: Pt[]; from: StemPoint }, trim = 0.62): number {
    const { o } = this;
    const w0 = clamp(b.from.width * 0.72, o.unit * 0.012, o.unit * 0.034);
    const w1 = o.unit * 0.008;
    const e = this.addStem(b.line, w0, w1, b.from.element);
    // The end of a branch runs under its bloom, so nothing may sprout from it.
    this.addStemPoints(b.line.slice(0, Math.max(2, Math.round(b.line.length * trim))), w0, w1, e.id);
    this.field.stampLine(b.line, o.unit * 0.05);
    return e.id;
  }

  /** Lays down a caller's stems and blooms, as `mainStem` and `bloomAt` would have. */
  plant(p: Planted): void {
    const { o, field } = this;
    p.stems.forEach((s) => {
      if (s.line.length < 2) return;
      const [w0, w1] = s.widths;
      const e = this.addStem(s.line, w0, w1, -1);
      this.addStemPoints(s.line, w0, w1, e.id);
      field.stampLine(s.line, Math.max(w0, o.unit * 0.05));
    });
    p.blooms.forEach((b, i) => {
      const r = this.rng.fork(`pb${i}`);
      const built = this.kit.hero(r, b.at, b.radius, b.facing, { index: b.flower, variant: b.variant });
      this.add('bloom', LAYER.bloom, built.parts, b.at, -1);
      field.stampDisc(b.at[0], b.at[1], b.radius, 1.02);
    });
  }

  /** Phase: hero blooms, largest holes first. */
  phaseBlooms(limit: number, rMin: number): void {
    const { o, field } = this;
    const maxTries = limit * 6;
    let placed = 0;
    for (let tries = 0; tries < maxTries && placed < limit; tries++) {
      const goal = field.largest(this.reachLimit, this.excluded);
      if (!goal || goal.r < rMin) break;
      const r = this.rng.fork(`g${tries}`);
      const R = clamp(goal.r * r.range(0.72, 0.92), rMin, o.unit * r.range(0.72, 1));
      const c: Pt = [goal.x, goal.y];
      // Flowers lean away from the plant and slightly to the light.
      const near = this.nearestStem(c);
      const away = near ? Math.atan2(c[1] - near.p[1], c[0] - near.p[0]) : -Math.PI / 2;
      const facing = away + angleDiff(away, -Math.PI / 2) * 0.3 + r.jit(0.4);
      const built = this.kit.hero(r, c, R, facing);
      const b = this.clear(built.parts) ? this.branchTo(built.anchor, facing, this.reachLimit * 1.15) : null;
      if (!this.clear(built.parts) || (!b && !o.scattered)) {
        this.excluded.push({ x: goal.x, y: goal.y, r: goal.r * 0.6 });
        continue;
      }
      const stemId = b ? this.commitBranch(b) : -1;
      this.add('bloom', LAYER.bloom, built.parts, c, stemId);
      field.stampDisc(c[0], c[1], R, 1.02);
      this.clearNear(c, goal.r * 2);
      placed++;
    }
  }

  nearestStem(c: Pt): StemPoint | null {
    if (!this.stems.length) return null;
    const hit = this.stemIndex.nearest(c, this.stems);
    if (hit >= 0) return this.stems[hit]!;
    let best: StemPoint | null = null;
    let bd = Infinity;
    for (const s of this.stems) {
      const d = dist(s.p, c);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  clearNear(c: Pt, r: number): void {
    for (let i = this.excluded.length - 1; i >= 0; i--) {
      const e = this.excluded[i]!;
      if (Math.hypot(e.x - c[0], e.y - c[1]) < r) this.excluded.splice(i, 1);
    }
  }

  /** Phase: leaves hung at nodes along the stems, alternating sides. */
  phaseLeaves(fromId = 0): void {
    const { o, field } = this;
    const s = o.leafScale ?? 1;
    const L = o.unit * 0.85 * s;
    const stems = this.elements.filter((e) => e.type === 'stem' && e.line && e.id >= fromId);
    for (const e of stems) {
      const rib = e.line!;
      const len = rib.length;
      const r = this.rng.fork(`l${e.id}`);
      const spacing = Math.max(3, Math.round(len / Math.max(2, (lineLen(rib) / (o.unit * 0.8)) * o.density)));
      let side = r.chance(0.5) ? 1 : -1;
      const start = Math.max(1, Math.round(len * 0.08));
      for (let i = start; i < len - 1; i += spacing) {
        const p = rib[i]!;
        const a = Math.atan2(rib[i + 1]![1] - rib[i - 1]![1], rib[i + 1]![0] - rib[i - 1]![0]);
        side = -side;
        const dir = a + side * r.range(0.62, 1.05);
        const piece = this.kit.side(r);
        const size = L * r.range(0.62, 1.12);
        const fit = this.fitLeaf(p, dir, size);
        if (fit < o.unit * 0.3) continue;
        const parts = piece(i, p, dir, fit);
        if (!this.clear(parts)) continue;
        this.add('leaf', LAYER.leaf, parts, p, e.id);
        const c = polar(p, dir, fit * 0.55);
        field.stampDisc(c[0], c[1], fit * 0.36, 0.95);
      }
    }
  }

  /** How long a leaf may be in a direction before it runs out of room. */
  fitLeaf(p: Pt, dir: number, wanted: number): number {
    const { field } = this;
    let len = 0;
    const step = field.cell;
    for (; len < wanted; len += step) {
      const q = polar(p, dir, len);
      if (field.at(q[0], q[1]) < (len < step * 3 ? -this.o.unit : this.o.unit * 0.02)) break;
    }
    return len;
  }

  /** Phase: sprays into mid-sized holes, on branches that become stems themselves. */
  phaseSprays(rMin: number, limit: number): void {
    const { o, field } = this;
    const make = this.kit.spray;
    if (!make) return;
    let placed = 0;
    for (let tries = 0; tries < limit * 5 && placed < limit; tries++) {
      const goal = field.largest(this.reachLimit, this.excluded);
      if (!goal || goal.r < rMin) break;
      const r = this.rng.fork(`s${tries}`);
      const c: Pt = [goal.x, goal.y];
      const near = this.nearestStem(c);
      if (!near) break;
      const toward = Math.atan2(c[1] - near.p[1], c[0] - near.p[0]);
      const size = clamp(goal.r * 1.5, o.unit * 0.35, o.unit * 1.7);
      const dir = toward + angleDiff(toward, -Math.PI / 2) * 0.25;
      const base = polar(c, dir + Math.PI, Math.min(goal.r * 0.8, size * 0.5));
      const spray = make(r, base, dir, size);
      const b = this.clear(spray) ? this.branchTo(base, dir, this.reachLimit) : null;
      if (!b) {
        this.excluded.push({ x: goal.x, y: goal.y, r: goal.r * 0.7 });
        continue;
      }
      const stemId = this.commitBranch(b);
      this.add('spray', LAYER.spray, spray, base, stemId);
      field.stampDisc(c[0], c[1], goal.r, 0.9);
      this.clearNear(c, goal.r * 2);
      placed++;
    }
  }

  /** The shortest clear run from a point out to the edge of the region, as [edge point, heading in]. */
  entry(c: Pt): { at: Pt; heading: number; length: number } | null {
    const { o, field } = this;
    const [x0, y0, x1, y1] = o.region.bounds;
    const near = field.cell * 2;
    let best: { at: Pt; heading: number; length: number } | null = null;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU;
      for (let len = field.cell; !best || len < best.length; len += field.cell) {
        const q = polar(c, a, len);
        if (o.forbid?.(q[0], q[1]) || field.at(q[0], q[1]) < 0) break;
        if (q[0] < x0 + near || q[0] > x1 - near || q[1] < y0 + near || q[1] > y1 - near) {
          best = { at: q, heading: a + Math.PI, length: len };
          break;
        }
      }
    }
    return best;
  }

  /**
   * Phase: space walled in by text, such as beside a run of short lines. Nothing can branch across
   * the text, so a new stem comes in from the edge of the page. Returns the first new element id.
   */
  phasePockets(rMin: number, limit: number): number {
    const { o, field } = this;
    const first = this.elements.length;
    const [x0, y0, x1, y1] = o.region.bounds;
    const size = Math.max(x1 - x0, y1 - y0);
    const skipped: Circle[] = [];
    for (let placed = 0, tries = 0; placed < limit && tries < limit * 4; tries++) {
      const goal = field.largest(Infinity, skipped);
      if (!goal || goal.r < rMin) break;
      const way = this.entry([goal.x, goal.y]);
      const before = this.elements.length;
      if (way) this.mainStem({ at: way.at, heading: way.heading, length: (way.length + goal.r * 0.8) / size }, 100 + tries);
      if (this.elements.length === before) {
        skipped.push(goal);
        continue;
      }
      placed++;
    }
    return first;
  }

  /** Phase: buds, leaflets and tendrils tucked into what is left. */
  phaseFill(rMin: number, limit: number): void {
    const { o, field } = this;
    let placed = 0;
    for (let tries = 0; tries < limit * 3 && placed < limit; tries++) {
      const goal = field.largest(this.reachLimit, this.excluded);
      if (!goal || goal.r < rMin) break;
      const r = this.rng.fork(`f${tries}`);
      const c: Pt = [goal.x, goal.y];
      const near = this.nearestStem(c);
      if (!near) break;
      const d = dist(near.p, c);
      if (d > o.unit * 1.5) {
        this.excluded.push({ x: goal.x, y: goal.y, r: goal.r });
        continue;
      }
      const dir = Math.atan2(c[1] - near.p[1], c[0] - near.p[0]);
      const size = clamp(d + goal.r * 0.7, o.unit * 0.12, o.unit * 0.8);
      const roll = r.next();
      const make = this.kit.filler(r);
      let parts: Part[];
      let type: Element['type'] = 'leaf';
      if (roll < 0.45) {
        parts = make.leaf(near.p, dir, size);
      } else if (roll < 0.75 || !o.tendrils) {
        const stem = hermite(near.p, polar([0, 0], near.tangent, d), c, polar([0, 0], dir, d * 0.6), 10);
        const w0 = o.unit * 0.012;
        const w1 = o.unit * 0.006;
        const stalk = this.kit.stem(stem, w0, w1);
        parts = make.knob(c, dir, Math.max(goal.r * 0.9, o.unit * 0.12));
        type = 'bud';
        if (this.clear([...stalk, ...parts])) {
          const e = this.add('stem', LAYER.stem, stalk, near.p, near.element);
          e.line = stem;
          e.widths = [w0, w1];
        } else parts = [];
      } else {
        parts = make.curl(near.p, near.tangent + r.jit(0.6), Math.max(goal.r, o.unit * 0.2));
        type = 'tendril';
      }
      field.stampDisc(c[0], c[1], goal.r, 0.92);
      if (!parts.length || !this.clear(parts)) continue;
      this.add(type, type === 'bud' ? LAYER.bloom : LAYER.leaf, parts, near.p, near.element);
      placed++;
    }
  }

  /** Scattered layouts have no stems: every point counts as reachable. */
  openField(): void {
    this.field.reach.fill(0);
  }
}

function lineLen(l: readonly Pt[]): number {
  let n = 0;
  for (let i = 1; i < l.length; i++) n += dist(l[i - 1]!, l[i]!);
  return n;
}

export function grow(o: GrowOptions): Growth {
  const g = new Grower(o);
  const { unit, density } = o;
  if (o.emblem) {
    const [x0, y0, x1, y1] = o.region.bounds;
    const c: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
    const size = Math.min(x1 - x0, y1 - y0);
    const r = o.rng.fork('emblem');
    const side = g.kit.side(r, true);
    const lean = r.jit(0.5);
    for (const s of [1, -1]) {
      const a = Math.PI / 2 + s * (1.05 + r.jit(0.2)) + lean;
      g.add('leaf', LAYER.leaf, side(s, c, a, size * 0.46), c, -1);
    }
    g.bloomAt([c[0], c[1] - size * 0.04], -Math.PI / 2 + lean * 0.3, size * 0.36, -1);
    return { elements: g.elements, field: g.field };
  }
  const D = clamp(density, 0.1, 1.6);
  if (o.planted) {
    // The structure is the caller's: dress it with foliage, a few sprays and small fillers.
    g.plant(o.planted);
    g.phaseLeaves();
    g.excluded.length = 0;
    g.phaseSprays(unit * lerp(0.6, 0.4, clamp(D, 0, 1)), Math.round(o.planted.blooms.length * 0.6 * D) + 1);
    g.excluded.length = 0;
    g.phaseFill(unit * lerp(0.32, 0.16, clamp(D, 0, 1)), Math.round(o.planted.blooms.length * 3 * D) + 2);
    return { elements: g.elements, field: g.field };
  }
  o.seeds.forEach((s, i) => g.mainStem(s, i));
  if (o.scattered || !g.stems.length) g.openField();

  const [x0, y0, x1, y1] = o.region.bounds;
  let area = 0;
  for (const v of g.field.inside) area += v;
  area *= g.field.cell ** 2;
  void x0;
  void y0;
  void x1;
  void y1;
  // Flower coverage aims at the same share of the region at any size.
  const bloomArea = Math.PI * (unit * 0.82) ** 2;
  const bloomLimit = Math.max(1, Math.round(((area * 0.34) / bloomArea) * D));
  g.phaseBlooms(bloomLimit, unit * lerp(0.62, 0.42, clamp(D, 0, 1)));
  if (!o.scattered) g.phaseLeaves();
  g.excluded.length = 0;
  g.phaseSprays(unit * lerp(0.6, 0.36, clamp(D, 0, 1)), Math.round(bloomLimit * 1.3 * D) + 1);
  g.phaseBlooms(Math.ceil(bloomLimit * 0.5), unit * 0.3);
  g.excluded.length = 0;
  if (o.forbid && !o.scattered) {
    const first = g.phasePockets(unit * 0.5, 3);
    if (g.elements.length > first) {
      g.phaseBlooms(Math.ceil(bloomLimit * 0.25), unit * 0.3);
      g.phaseLeaves(first);
      g.excluded.length = 0;
      g.phaseSprays(unit * 0.36, 3);
      g.excluded.length = 0;
    }
  }
  if (!o.scattered) g.phaseFill(unit * lerp(0.3, 0.13, clamp(D, 0, 1)), Math.round(bloomLimit * 10 * D) + 2);
  return { elements: g.elements, field: g.field };
}

export { TAU };
