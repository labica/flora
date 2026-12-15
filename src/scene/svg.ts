/** Scene to SVG text. Works anywhere, including server rendering and web workers. */
import type { Pt } from '../core/geom.ts';
import type { DrawOp, Paint, Scene, Sub } from './types.ts';

const num = (v: number): string => {
  const s = v.toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
};

/** Default point tolerance in pixels: below what a screen can show at 1x. */
const TOLERANCE = 0.08;

/**
 * Ramer-Douglas-Peucker on an index range, iterative so long stems cannot exhaust the stack.
 * A point's distance is |cross| / length of the chord, computed in that order so results match
 * the per-point formula exactly; the chord's length is worked out once per range.
 */
function mark(pts: readonly Pt[], from: number, to: number, tol: number, keep: boolean[]): void {
  const stack: number[] = [from, to];
  while (stack.length) {
    const b = stack.pop()!;
    const a = stack.pop()!;
    const pa = pts[a]!;
    const pb = pts[b]!;
    const ax = pa[0];
    const ay = pa[1];
    const dx = pb[0] - ax;
    const dy = pb[1] - ay;
    const len = Math.hypot(dx, dy);
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const p = pts[i]!;
      const d = len === 0 ? Math.hypot(p[0] - ax, p[1] - ay) : Math.abs((p[0] - ax) * dy - (p[1] - ay) * dx) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at >= 0 && worst > tol) {
      keep[at] = true;
      stack.push(a, at, at, b);
    }
  }
}

/** A turn sharper than this is a tip or a notch, not part of a curve. */
const CORNER = 0.7;

/**
 * Keeps corners and their neighbours. A spline through a sharp tip overshoots when the spacing
 * around it turns uneven, which grows spikes on fine parts.
 */
function markCorners(pts: readonly Pt[], closed: boolean, keep: boolean[]): void {
  const n = pts.length;
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const a = pts[(i + n - 1) % n]!;
    const b = pts[i]!;
    const c = pts[(i + 1) % n]!;
    const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > CORNER) {
      keep[(i + n - 1) % n] = true;
      keep[i] = true;
      keep[(i + 1) % n] = true;
    }
  }
}

/** Drops points that do not move the shape by more than `tol`. */
export function simplify(pts: readonly Pt[], closed: boolean, tol: number, smooth = false): readonly Pt[] {
  if (tol <= 0 || pts.length < 5) return pts;
  const n = pts.length;
  const keep = new Array<boolean>(n).fill(false);
  keep[0] = true;
  keep[n - 1] = true;
  if (smooth) markCorners(pts, closed, keep);
  if (closed) {
    let far = 0;
    let best = -1;
    for (let i = 1; i < n; i++) {
      const d = Math.hypot(pts[i]![0] - pts[0]![0], pts[i]![1] - pts[0]![1]);
      if (d > best) {
        best = d;
        far = i;
      }
    }
    keep[far] = true;
    mark(pts, 0, far, tol, keep);
    mark(pts, far, n - 1, tol, keep);
  } else {
    mark(pts, 0, n - 1, tol, keep);
  }
  const out = pts.filter((_, i) => keep[i]);
  return out.length >= (closed ? 3 : 2) ? out : pts;
}

/**
 * A whole number of 1/10^digits pixels as SVG wants it: no leading zero, no trailing zeros,
 * `-0` as `0`. Built by hand, since `toString` and a regular expression per number was most of
 * the time spent writing an SVG.
 */
export function formatUnits(v: number, digits = 1): string {
  if (!Number.isSafeInteger(v)) return digits === 1 ? (v / 10).toString().replace(/^(-?)0\./, '$1.') : (v / 10 ** digits).toString();
  if (digits === 0) return v === 0 ? '0' : `${v}`;
  const scale = digits === 1 ? 10 : 10 ** digits;
  const a = v < 0 ? -v : v;
  const whole = Math.floor(a / scale);
  let frac = a - whole * scale;
  let s = v < 0 ? '-' : '';
  if (whole) s += whole;
  if (frac) {
    let f = `${frac}`;
    while (f.length < digits) f = `0${f}`;
    while (frac % 10 === 0) {
      frac /= 10;
      f = f.slice(0, -1);
    }
    s += `.${f}`;
  } else if (!whole) {
    s = '0';
  }
  return s;
}

/**
 * Relative commands at 0.1 px (or `digits` decimals), tracking the rounded position so error
 * never accumulates. A Catmull-Rom spline's control points mirror across each joint, so the
 * shorthand `s` drops a third of the numbers. Rounding can break the mirror on tiny parts; those
 * segments stay `c`.
 */
export function pathData(subs: readonly Sub[], tolerance = 0, digits = 1): string {
  const scale = 10 ** digits;
  const tenth = (v: number): number => Math.round(v * scale);
  let d = '';
  // Numbers within one command run are spaced apart, except before a minus sign.
  let first = true;
  const put = (v: number): void => {
    const s = formatUnits(v, digits);
    d += first || s.charCodeAt(0) === 45 ? s : ` ${s}`;
    first = false;
  };
  const command = (c: string): void => {
    d += c;
    first = true;
  };
  for (const input of subs) {
    if (input.pts.length < 2) continue;
    const closed = !!input.closed;
    const pts = simplify(input.pts, closed, tolerance, !!input.smooth);
    let cx = tenth(pts[0]![0]);
    let cy = tenth(pts[0]![1]);
    command('M');
    put(cx);
    put(cy);
    if (input.smooth && pts.length > 2) {
      // The Catmull-Rom cubics of `cubicSegments`, written out as they are made.
      const n = pts.length;
      const at = (i: number): Pt => (closed ? pts[((i % n) + n) % n]! : pts[Math.max(0, Math.min(n - 1, i))]!);
      const count = closed ? n : n - 1;
      let run = '';
      let mx = NaN;
      let my = NaN;
      for (let i = 0; i < count; i++) {
        const p0 = at(i - 1);
        const p1 = at(i);
        const p2 = at(i + 1);
        const p3 = at(i + 2);
        const q0 = tenth(p1[0] + (p2[0] - p0[0]) / 6);
        const q1 = tenth(p1[1] + (p2[1] - p0[1]) / 6);
        const q2 = tenth(p2[0] - (p3[0] - p1[0]) / 6);
        const q3 = tenth(p2[1] - (p3[1] - p1[1]) / 6);
        const q4 = tenth(p2[0]);
        const q5 = tenth(p2[1]);
        const mirrored = Math.abs(mx - q0) <= 1 && Math.abs(my - q1) <= 1;
        const want = mirrored ? 's' : 'c';
        if (want !== run) {
          command(want);
          run = want;
        }
        if (!mirrored) {
          put(q0 - cx);
          put(q1 - cy);
        }
        put(q2 - cx);
        put(q3 - cy);
        put(q4 - cx);
        put(q5 - cy);
        mx = 2 * q4 - q2;
        my = 2 * q5 - q3;
        cx = q4;
        cy = q5;
      }
    } else {
      command('l');
      for (let i = 1; i < pts.length; i++) {
        const x = tenth(pts[i]![0]);
        const y = tenth(pts[i]![1]);
        put(x - cx);
        put(y - cy);
        cx = x;
        cy = y;
      }
    }
    if (closed) d += 'z';
  }
  return d;
}

/** Shorter paths cost more as a reference than as text. */
const SHARE_FROM = 48;

class Defs {
  private readonly body: string[] = [];
  private readonly seen = new Map<string, string>();
  private readonly ramps = new Map<string, string>();
  private readonly data = new Map<readonly Sub[], string>();
  private readonly uses = new Map<string, number>();
  private next = 0;
  private readonly prefix: string;
  private readonly tolerance: number;
  private readonly digits: number;
  constructor(prefix: string, tolerance: number, digits = 1) {
    this.prefix = prefix;
    this.tolerance = tolerance;
    this.digits = digits;
  }

  private add(key: string, build: (id: string) => string): string {
    const hit = this.seen.get(key);
    if (hit) return hit;
    const id = `${this.prefix}${(this.next++).toString(36)}`;
    this.seen.set(key, id);
    this.body.push(build(id));
    return id;
  }

  d(subs: readonly Sub[]): string {
    let d = this.data.get(subs);
    if (d === undefined) {
      d = pathData(subs, this.tolerance, this.digits);
      this.data.set(subs, d);
    }
    return d;
  }

  /** First pass: how often each outline appears, so repeats can share one definition. */
  count(ops: readonly DrawOp[]): void {
    const tally = (subs: readonly Sub[]): void => {
      const d = this.d(subs);
      this.uses.set(d, (this.uses.get(d) ?? 0) + 1);
    };
    for (const op of ops) {
      if (op.op === 'group') {
        if (op.clip) tally(op.clip);
        this.count(op.ops);
      } else {
        tally(op.subs);
      }
    }
  }

  /** The start of a shape tag: an inline path, or a `use` of a shared one. */
  shape(d: string): string {
    if (d.length < SHARE_FROM || (this.uses.get(d) ?? 0) < 2) return `<path d="${d}"`;
    return `<use href="#${this.add(`p${d}`, (id) => `<path id="${id}" d="${d}"/>`)}"`;
  }

  paint(p: Paint): string {
    if (typeof p === 'string') return p;
    const stops = p.stops
      .map((s) => `<stop offset="${+s.at.toFixed(3)}" stop-color="${s.color}"${s.opacity === undefined ? '' : ` stop-opacity="${+s.opacity.toFixed(2)}"`}/>`)
      .join('');
    const tag = p.type === 'linear' ? 'linearGradient' : 'radialGradient';
    const place = p.type === 'linear' ? `x1="${num(p.from[0])}" y1="${num(p.from[1])}" x2="${num(p.to[0])}" y2="${num(p.to[1])}"` : `cx="${num(p.center[0])}" cy="${num(p.center[1])}" r="${num(p.radius)}"`;
    // Gradients with the same colours inherit stops and units from the first one.
    const rampKey = tag + stops;
    const id = this.add(tag + place + stops, (id) => {
      const ramp = this.ramps.get(rampKey);
      if (ramp) return `<${tag} id="${id}" href="#${ramp}" ${place}/>`;
      this.ramps.set(rampKey, id);
      return `<${tag} id="${id}" gradientUnits="userSpaceOnUse" ${place}>${stops}</${tag}>`;
    });
    return `url(#${id})`;
  }

  clip(subs: readonly Sub[]): string {
    const d = this.d(subs);
    return this.add(`c${d}`, (id) => `<clipPath id="${id}">${this.shape(d)}/></clipPath>`);
  }

  toString(): string {
    return this.body.length ? `<defs>${this.body.join('')}</defs>` : '';
  }
}

function common(op: { opacity?: number; blend?: string }): string {
  let s = '';
  if (op.opacity !== undefined && op.opacity < 0.995) s += ` opacity="${+op.opacity.toFixed(2)}"`;
  if (op.blend) s += ` style="mix-blend-mode:${op.blend}"`;
  return s;
}

/** The larger side of a shape's box, strokes included. */
function extent(op: Exclude<DrawOp, { op: 'group' }>): number {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of op.subs) {
    for (const p of s.pts) {
      if (p[0] < x0) x0 = p[0];
      if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[1] > y1) y1 = p[1];
    }
  }
  return Math.max(x1 - x0, y1 - y0) + (op.op === 'stroke' ? op.width : 0);
}

/** Drops shapes smaller than `minSize` pixels, keeping groups whose content survives. */
function pruned(ops: readonly DrawOp[], minSize: number): DrawOp[] {
  const out: DrawOp[] = [];
  for (const op of ops) {
    if (op.op === 'group') {
      const inner = pruned(op.ops, minSize);
      if (inner.length) out.push(inner.length === op.ops.length && inner.every((o, i) => o === op.ops[i]) ? op : { ...op, ops: inner });
    } else if (extent(op) >= minSize) {
      out.push(op);
    }
  }
  return out;
}

function emit(ops: readonly DrawOp[], defs: Defs): string {
  let out = '';
  for (const op of ops) {
    if (op.opacity !== undefined && op.opacity <= 0) continue;
    if (op.op === 'group') {
      const body = emit(op.ops, defs);
      if (!body) continue;
      let a = common(op);
      if (op.clip) a += ` clip-path="url(#${defs.clip(op.clip)})"`;
      if (op.matrix) a += ` transform="matrix(${op.matrix.map((v) => +v.toFixed(4)).join(' ')})"`;
      out += `<g${a}>${body}</g>`;
      continue;
    }
    const d = defs.d(op.subs);
    if (!d) continue;
    if (op.op === 'fill') {
      out += `${defs.shape(d)} fill="${defs.paint(op.paint)}"${common(op)}/>`;
    } else {
      const cap = op.cap && op.cap !== 'round' ? ` stroke-linecap="${op.cap}"` : '';
      out += `${defs.shape(d)} fill="none" stroke="${defs.paint(op.paint)}" stroke-width="${+op.width.toFixed(2)}"${cap}${common(op)}/>`;
    }
  }
  return out;
}

export interface SvgOptions {
  /** Id prefix for gradients and clips. Give each inline SVG on a page its own. */
  idPrefix?: string;
  title?: string;
  /** Points closer to the shape than this many pixels are dropped. Raise it for small file sizes. */
  tolerance?: number;
  /**
   * Decimals kept in path coordinates: 1 (the default) is 0.1 px, 0 whole pixels. 0 cuts the
   * file by about a third but moves edges by up to half a pixel, which thickens fine lines.
   */
  precision?: 0 | 1 | 2;
  /**
   * Shapes whose larger side is under this many pixels are left out: specks, dots and the finest
   * hatching. 0 (the default) keeps everything. Around 1.5 suits thumbnails.
   */
  minSize?: number;
  /**
   * Level of detail for showing the ornament smaller than it was made: screen pixels per scene
   * pixel, such as 0.25 for a 160 px thumbnail of a 640 px ornament. The SVG keeps the same shapes
   * and viewBox but takes the displayed size, and drops only what that size cannot show: points
   * within 0.08 screen pixels and shapes under 0.75 screen pixels. The options above, when given,
   * win; add `precision: 0` for a smaller file at some cost to fine lines. 1 (the default)
   * changes nothing.
   */
  lod?: number;
}

export function toSVG(scene: Scene, options: SvgOptions = {}): string {
  const lod = options.lod && options.lod > 0 && options.lod < 1 ? options.lod : 1;
  const tolerance = options.tolerance ?? TOLERANCE / lod;
  // Whole pixels thicken fine lines visibly even at a quarter size, so lod keeps the decimals.
  const precision = options.precision ?? 1;
  const minSize = options.minSize ?? (lod < 1 ? 0.75 / lod : 0);
  const defs = new Defs(options.idPrefix ?? 'fl', tolerance, precision);
  const bg = scene.background
    ? `<rect width="${scene.width}" height="${scene.height}" fill="${defs.paint(scene.background)}"/>`
    : '';
  const ops = minSize ? pruned(scene.ops, minSize) : scene.ops;
  defs.count(ops);
  const body = emit(ops, defs);
  const title = options.title ? `<title>${options.title.replace(/[<&>]/g, '')}</title>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${scene.width} ${scene.height}" width="${lod < 1 ? +(scene.width * lod).toFixed(2) : scene.width}" height="${lod < 1 ? +(scene.height * lod).toFixed(2) : scene.height}" stroke-linecap="round" stroke-linejoin="round" style="isolation:isolate">` +
    `${title}${defs}${bg}${body}</svg>`
  );
}

/** A `data:` URL escaping only what URLs and CSS need, far shorter than `encodeURIComponent`. */
export function svgDataURL(svg: string): string {
  const safe = svg.replace(/"/g, "'").replace(/[%#<>&\\^`{|}]|[^\x20-\x7e]/g, encodeURIComponent);
  return `data:image/svg+xml,${safe}`;
}
