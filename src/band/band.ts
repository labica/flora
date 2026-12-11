/**
 * Band: layered sea instead of growth. The region is cut across its short side into bands, deep
 * to light, each edge a wave; white crests repeat along every edge and a foam line runs along the
 * shore, with sand below it when `ground` is given (themes 04 Songjeong Swell and 23 Boracay; a
 * motif repeated along a curve, after Kaplan 2002). Nothing grows; the bands fill the region.
 */
import type { Ink, Part, PartRole } from '../botany/part.ts';
import { bounds, clamp, lerp, pointInPolygon } from '../core/geom.ts';
import type { Pt } from '../core/geom.ts';
import type { Rng } from '../core/rng.ts';
import { LAYER } from '../grow/engine.ts';
import type { Element, Growth } from '../grow/engine.ts';
import { Field } from '../grow/field.ts';
import type { FieldOptions } from '../grow/field.ts';
import type { Region } from '../grow/region.ts';

export interface BandOptions {
  region: Region;
  rng: Rng;
  /** Design scale in pixels; a band is about this deep. */
  unit: number;
  /** 0 calm to 1 busy: how many crests ride each edge. */
  density: number;
  /** Number of bloom inks in the palette; bands use them deep to light. */
  variants: number;
  /** Tiles repeat across their edges, so the waves must too. */
  wrap?: FieldOptions;
  /** Points nothing may touch, such as text. */
  forbid?: (x: number, y: number) => boolean;
  /** Share of the depth, at the shore side, that is sand. */
  ground?: number;
}

export function band(o: BandOptions): Growth {
  const { region, rng, unit } = o;
  const [x0, y0, x1, y1] = region.bounds;
  const W = Math.max(1, x1 - x0);
  const H = Math.max(1, y1 - y0);
  // Work along the long side (u) and across it (v), sea at v0 and shore at v1.
  const tall = H > W;
  const [u0, u1, v0, v1] = tall ? [y0, y1, x0, x1] : [x0, x1, y0, y1];
  const U = u1 - u0;
  const V = v1 - v0;
  const xy = (u: number, v: number): Pt => (tall ? [v, u] : [u, v]);
  const wrapU = tall ? !!o.wrap?.wrapY : !!o.wrap?.wrapX;
  // A tile that also repeats across the bands: no sand, and the bands cycle, the last wave coming
  // round again as the top band's edge one depth higher, so the seam falls on a wave.
  const wrapV = tall ? !!o.wrap?.wrapX : !!o.wrap?.wrapY;
  const inside = (x: number, y: number): boolean => region.contains(x, y) && !o.forbid?.(x, y);
  const insideUV = (u: number, v: number): boolean => {
    const [x, y] = xy(u, v);
    return inside(x, y);
  };

  // Edges: the first is the sea side of the region; then one wave per band; the shore last.
  const sand = wrapV ? 0 : clamp(o.ground ?? 0, 0, 0.8);
  const seaDepth = V * (1 - sand);
  const count = clamp(Math.round(seaDepth / (unit * 0.8)), 2, 6);
  const r = rng.fork('edges');
  const fit = (len: number): number => (wrapU ? U / Math.max(1, Math.round(U / len)) : len);
  const edges: ((u: number) => number)[] = [() => v0 - 1];
  for (let k = 1; k <= count; k++) {
    const share = k / count;
    const base = v0 + seaDepth * (share * 0.9 + 0.1 * share * share) + r.jit(unit * 0.08);
    const amp = unit * (0.07 + 0.1 * share);
    const len1 = fit(unit * r.range(1.6, 2.6));
    const len2 = fit(len1 / r.range(2.2, 3.2));
    const p1 = r.range(0, Math.PI * 2);
    const p2 = r.range(0, Math.PI * 2);
    edges.push((u) => base + amp * Math.sin(((u - u0) / len1) * Math.PI * 2 + p1) + amp * 0.35 * Math.sin(((u - u0) / len2) * Math.PI * 2 + p2));
  }
  // Wrapping across: [top, last wave one depth up, waves..., last wave, bottom]. The strip above the
  // raised last wave is the band that the last wave cuts off at the bottom; the strip below the
  // last wave is the first band again. Either way each colour carries on across the seam.
  if (wrapV) {
    const last = edges[count]!;
    edges.splice(1, 0, (u) => last(u) - V);
    edges.push(() => v1 + 1);
  } else if (sand > 0) edges.push(() => v1 + 1);
  // Without sand the last band runs to the region's far side.
  else edges[count] = () => v1 + 1;
  // Edges that carry crests: every wave, ending at the shore (sea and sand, or the last wave).
  const firstWave = wrapV ? 2 : 1;
  const shore = wrapV ? count + 1 : sand > 0 ? count : count - 1;

  const elements: Element[] = [];
  const cellSize = clamp(unit / 7, Math.max(1, Math.max(W, H) / 360), Math.max(Math.min(W, H) / 12, 2));
  const field = new Field(region, cellSize, o.wrap);
  let born = 0;
  const add = (type: Element['type'], layer: number, part: Part, origin: Pt): void => {
    elements.push({ id: elements.length, type, layer, parts: [part], born: born++, parent: -1, origin });
  };

  // Fills: column by column, two pixels apart, keeping each band's runs that are inside; runs that
  // carry on from the last column grow one shape, anything else starts a new one.
  const step = 2;
  const bandCount = edges.length - 1;
  // Which sea band (0 deepest) each fill is: with wrapping, the top strip is the last sea band and
  // the bottom strip the first.
  const seaBands = sand > 0 ? bandCount - 1 : wrapV ? count : bandCount;
  const seaIndex = (k: number): number => (!wrapV ? k : k === 0 ? count - 1 : k === bandCount - 1 ? 0 : k - 1);
  const columns: number[] = [];
  for (let u = u0; u < u1; u += step) columns.push(u);
  columns.push(u1);
  for (let k = 0; k < bandCount; k++) {
    const isSand = sand > 0 && k === bandCount - 1;
    const share = seaBands > 1 ? seaIndex(k) / (seaBands - 1) : 0;
    const variant = clamp(Math.floor(clamp(share, 0, 0.999) * o.variants), 0, Math.max(0, o.variants - 1));
    const ink: Ink = isSand ? 'gold' : 'bloom';
    const tone = isSand ? 0.8 : lerp(0.34, 0.6, clamp(share, 0, 1));
    let open: { top: Pt[]; bottom: Pt[] }[] = [];
    const close = (s: { top: Pt[]; bottom: Pt[] }): void => {
      if (s.top.length < 2) return;
      // The field learns the whole span of every few columns, for the emptiness statistic.
      for (let i = 0; i < s.top.length; i += 3) {
        const [u, a] = s.top[i]!;
        const b = s.bottom[i]![1];
        const span: Pt[] = [];
        for (let v = a; v < b; v += cellSize) span.push(xy(u, v));
        span.push(xy(u, b));
        field.stampLine(span, step * 1.5, cellSize);
      }
      const outline = [...s.top.map(([u, v]) => xy(u, v)), ...[...s.bottom].reverse().map(([u, v]) => xy(u, v))];
      // The gradient runs across the whole band, from its edge to its edge; a strip that is the
      // other end of a band wrapped round the tile takes that band's own edges, one depth along, so
      // the shading carries on across the seam.
      // Taken at one column for every piece of a band, so pieces split by text shade alike too.
      const mu = (u0 + u1) / 2;
      const [ea, eb] = !wrapV
        ? [edges[k]!(mu), edges[k + 1]!(mu)]
        : k === 0
          ? [edges[bandCount - 2]!(mu) - V, edges[bandCount - 1]!(mu) - V]
          : k === bandCount - 1
            ? [edges[1]!(mu) + V, edges[2]!(mu) + V]
            : [edges[k]!(mu), edges[k + 1]!(mu)];
      const axis: [Pt, Pt] = [xy(mu, ea), xy(mu, eb)];
      const part: Part = { ...piece('area', ink, isSand ? 0 : variant, outline, axis, unit, tone), sharp: true };
      // In a tile, only the wave edges are outlined: the cuts at the tile's sides, and along its
      // top and bottom when it wraps that way too, would show as a grid when it repeats.
      if (wrapU || wrapV) {
        const cut = (v: number): boolean => wrapV && (v <= v0 + 0.01 || v >= v1 - 0.01);
        const stretches: Pt[][] = [];
        for (const chain of [s.top, s.bottom]) {
          let run: Pt[] = [];
          for (const [u, v] of chain) {
            if (cut(v)) {
              if (run.length > 1) stretches.push(run);
              run = [];
            } else run.push(xy(u, v));
          }
          if (run.length > 1) stretches.push(run);
        }
        part.strokes = stretches;
      }
      add('band', LAYER.ghost, part, xy(s.top[0]![0], s.top[0]![1]));
    };
    // The last span a shape reached: its column, top and bottom.
    const tail = (s: { top: Pt[]; bottom: Pt[] }): [number, number, number] => [s.top[s.top.length - 1]![0], s.top[s.top.length - 1]![1], s.bottom[s.bottom.length - 1]![1]];
    // True when the strip joining two column spans is inside everywhere, sampled half a pixel
    // apart: a keep-out edge between two columns stops the join.
    const joins = (ua: number, a0: number, a1: number, ub: number, b0: number, b1: number): boolean => {
      for (let t = 0.25; t < 1; t += 0.25) {
        const u = lerp(ua, ub, t);
        const top = lerp(a0, b0, t);
        const bottom = lerp(a1, b1, t);
        for (let v = top; v < bottom; v += 0.5) if (!insideUV(u, v)) return false;
        if (!insideUV(u, bottom)) return false;
      }
      return true;
    };
    let prev: number | undefined;
    for (const u of columns) {
      const a = Math.max(v0, edges[k]!(u));
      const b = Math.min(v1, edges[k + 1]!(u));
      // Down the column: the band's exact edges and every whole pixel between, so a strip thinner
      // than a pixel survives and edges stay where the waves put them.
      const vs: number[] = [];
      if (b >= a) {
        vs.push(a);
        for (let v = Math.floor(a) + 1; v < b; v++) vs.push(v);
        if (b > a) vs.push(b);
      }
      const runs: [number, number][] = [];
      let start = -1;
      let reached = -1;
      for (const v of vs) {
        if (insideUV(u, v)) {
          if (start < 0) start = v;
          reached = v;
        } else if (start >= 0) {
          runs.push([start, reached]);
          start = -1;
        }
      }
      if (start >= 0) runs.push([start, reached]);
      // Tuck each bottom a little under the next band, where that is still inside, so no hairline
      // of background shows between two bands.
      const spans = runs.map(([top, bottom]): [number, number] => {
        const room = Math.min(1.5, v1 - bottom);
        return [top, bottom + (room > 0 && insideUV(u, bottom + room) ? room : 0)];
      });
      const carries =
        prev !== undefined &&
        spans.length === open.length &&
        spans.every(([top, bottom], i) => {
          const [pu, pt, pb] = tail(open[i]!);
          return top <= pb && bottom >= pt && joins(pu, pt, pb, u, top, bottom);
        });
      if (!carries) {
        // A shape that ends, or starts, runs on to a point in the next, or last, column, so no
        // sliver of background is left between it and its neighbour's slanting edge. Where the
        // band itself leaves the region in that column, the point is where it left; otherwise it
        // is the shape's own top.
        const gone = (w: number): number | undefined => {
          const top = Math.max(v0, edges[k]!(w));
          const bottom = Math.min(v1, edges[k + 1]!(w));
          return top > bottom ? clamp((top + bottom) / 2, v0, v1) : undefined;
        };
        for (const s of open) {
          const [pu, pt, pb] = tail(s);
          const v = gone(u) ?? pt;
          if (insideUV(u, v) && joins(pu, pt, pb, u, v, v)) {
            s.top.push([u, v]);
            s.bottom.push([u, v]);
          }
        }
        open.forEach(close);
        open = spans.map(([top, bottom]) => {
          const s = { top: [] as Pt[], bottom: [] as Pt[] };
          const v = prev === undefined ? top : (gone(prev) ?? top);
          if (prev !== undefined && insideUV(prev, v) && joins(prev, v, v, u, top, bottom)) {
            s.top.push([prev, v]);
            s.bottom.push([prev, v]);
          }
          return s;
        });
      }
      spans.forEach(([top, bottom], i) => {
        open[i]!.top.push([u, top]);
        open[i]!.bottom.push([u, bottom]);
      });
      prev = u;
    }
    open.forEach(close);
  }

  // Crests: a white crescent curling over each wave edge, repeated along it.
  const crests = rng.fork('crests');
  for (let k = firstWave; k <= shore; k++) {
    const edge = edges[k]!;
    const length = unit * crests.range(0.7, 1.1);
    const gap = length * lerp(2.2, 1.2, clamp(o.density, 0, 1.5) / 1.5);
    for (let u = u0 + crests.range(0, gap); u < u1; u += gap * crests.range(0.8, 1.25)) {
      const c = length * crests.range(0.7, 1.2);
      const h = c * crests.range(0.22, 0.34);
      const outer: Pt[] = [];
      const inner: Pt[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const uu = u + c * t;
        const bulge = Math.sin(Math.PI * t);
        outer.push(xy(uu, edge(uu) - h * bulge));
        inner.push(xy(uu, edge(uu) - h * 0.45 * bulge));
      }
      const outline = [...outer, ...inner.slice(1, -1).reverse()];
      if (!clear(outline, inside)) continue;
      add('wave', LAYER.leaf, piece('area', 'heart', 0, outline, [outer[0]!, outer[8]!], c, 0.95), outer[0]!);
    }
  }

  // The shore: a foam line along the last edge, in pieces so a gap can open around text.
  const shoreEdge = edges[shore]!;
  const pieceLen = unit * 0.9;
  for (let u = u0; u < u1; u += pieceLen) {
    const line: Pt[] = [];
    for (let i = 0; i <= 10; i++) {
      const uu = Math.min(u1, u + (pieceLen * i) / 10);
      line.push(xy(uu, shoreEdge(uu) + unit * 0.04));
    }
    const half = unit * 0.035;
    const outline = ribbonOf(line, half);
    if (!clear(outline, inside)) continue;
    // An area like the bands and crests, so every material paints it within the same margin.
    add('wave', LAYER.leaf, piece('area', 'heart', 0, outline, [line[0]!, line[10]!], pieceLen, 0.95), line[0]!);
  }
  return { elements, field };
}

function piece(role: PartRole, ink: Ink, variant: number, outline: Pt[], axis: [Pt, Pt], size: number, tone: number): Part {
  // Materials tone a part from a base by its role (line 0.16, body 0.38) and its shade.
  const base = role === 'line' ? 0.16 : 0.38;
  return { kind: 'motif', role, ink, variant, shade: (base - tone) / 0.14, outline, axis, size };
}

/** A strip of constant half-width along a line. */
function ribbonOf(line: readonly Pt[], half: number): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / d;
    const ny = (b[0] - a[0]) / d;
    left.push([p[0] + nx * half, p[1] + ny * half]);
    right.push([p[0] - nx * half, p[1] - ny * half]);
  });
  return [...left, ...right.reverse()];
}

/** True when the whole shape is inside: its edge a pixel apart, a copy pushed a little outward, and its inside. */
function clear(outline: readonly Pt[], inside: (x: number, y: number) => boolean): boolean {
  const [bx0, by0, bx1, by1] = bounds(outline);
  const cx = (bx0 + bx1) / 2;
  const cy = (by0 + by1) / 2;
  for (let i = 0; i < outline.length; i++) {
    const q = outline[i]!;
    const n = outline[(i + 1) % outline.length]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(n[0] - q[0], n[1] - q[1])));
    for (let s = 0; s < steps; s++) {
      const x = q[0] + ((n[0] - q[0]) * s) / steps;
      const y = q[1] + ((n[1] - q[1]) * s) / steps;
      if (!inside(x, y) || !inside(cx + (x - cx) * 1.06, cy + (y - cy) * 1.06)) return false;
    }
  }
  for (let y = Math.ceil(by0); y <= by1; y++) {
    for (let x = Math.ceil(bx0); x <= bx1; x++) if (pointInPolygon([x, y], outline) && !inside(x, y)) return false;
  }
  return true;
}
