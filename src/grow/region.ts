/** Regions: where an ornament may grow. Any point test works, so any shape can be filled. */
import { pointInPolygon } from '../core/geom.ts';
import type { Pt } from '../core/geom.ts';

export interface Region {
  bounds: readonly [number, number, number, number];
  contains(x: number, y: number): boolean;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function rect(x: number, y: number, w: number, h: number): Region {
  return { bounds: [x, y, x + w, y + h], contains: (px, py) => px >= x && px <= x + w && py >= y && py <= y + h };
}

export function roundedRect(x: number, y: number, w: number, h: number, r: number): Region {
  return {
    bounds: [x, y, x + w, y + h],
    contains(px, py) {
      const dx = Math.max(x + r - px, px - (x + w - r), 0);
      const dy = Math.max(y + r - py, py - (y + h - r), 0);
      return dx * dx + dy * dy <= r * r && px >= x && px <= x + w && py >= y && py <= y + h;
    },
  };
}

export function ellipse(cx: number, cy: number, rx: number, ry = rx): Region {
  return { bounds: [cx - rx, cy - ry, cx + rx, cy + ry], contains: (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 };
}

export function polygon(pts: readonly Pt[]): Region {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { bounds: [x0, y0, x1, y1], contains: (x, y) => pointInPolygon([x, y], pts) };
}

export function union(...rs: readonly Region[]): Region {
  return {
    bounds: [Math.min(...rs.map((r) => r.bounds[0])), Math.min(...rs.map((r) => r.bounds[1])), Math.max(...rs.map((r) => r.bounds[2])), Math.max(...rs.map((r) => r.bounds[3]))],
    contains: (x, y) => rs.some((r) => r.contains(x, y)),
  };
}

export function subtract(a: Region, ...holes: readonly Region[]): Region {
  return { bounds: a.bounds, contains: (x, y) => a.contains(x, y) && !holes.some((h) => h.contains(x, y)) };
}

/** A region from any predicate, for masks or text flow. */
export function mask(bounds: Region['bounds'], contains: Region['contains']): Region {
  return { bounds, contains };
}

/**
 * A test for "strictly inside any of these boxes, grown by `m`", the same answer as checking every
 * box in turn. Many boxes (one per text line or diagram label) are bucketed on a grid first, so a
 * point is checked only against the boxes over its cell.
 */
export function insideAny(boxes: readonly Box[], m = 0): (x: number, y: number) => boolean {
  const hit = (b: Box, x: number, y: number): boolean => x > b.x - m && x < b.x + b.width + m && y > b.y - m && y < b.y + b.height + m;
  if (boxes.length < 8) return (x, y) => boxes.some((b) => hit(b, x, y));
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let span = 0;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x - m);
    y0 = Math.min(y0, b.y - m);
    x1 = Math.max(x1, b.x + b.width + m);
    y1 = Math.max(y1, b.y + b.height + m);
    span += Math.max(b.width, b.height) + 2 * m;
  }
  if (!(x1 > x0 && y1 > y0) || !Number.isFinite(x0 + y0 + x1 + y1)) return (x, y) => boxes.some((b) => hit(b, x, y));
  // Cells about the size of a typical box, at most 128 a side.
  const cell = Math.max(span / boxes.length, (x1 - x0) / 128, (y1 - y0) / 128, 1e-6);
  const cols = Math.max(1, Math.ceil((x1 - x0) / cell));
  const rows = Math.max(1, Math.ceil((y1 - y0) / cell));
  const grid: number[][] = Array.from({ length: cols * rows }, () => []);
  boxes.forEach((b, k) => {
    const i0 = Math.max(0, Math.floor((b.x - m - x0) / cell));
    const i1 = Math.min(cols - 1, Math.floor((b.x + b.width + m - x0) / cell));
    const j0 = Math.max(0, Math.floor((b.y - m - y0) / cell));
    const j1 = Math.min(rows - 1, Math.floor((b.y + b.height + m - y0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) grid[j * cols + i]!.push(k);
  });
  return (x, y) => {
    if (!(x > x0 && x < x1 && y > y0 && y < y1)) return false;
    const i = Math.min(cols - 1, Math.floor((x - x0) / cell));
    const j = Math.min(rows - 1, Math.floor((y - y0) / cell));
    for (const k of grid[j * cols + i]!) if (hit(boxes[k]!, x, y)) return true;
    return false;
  };
}

/**
 * "Any of these regions contains the point", the same answer as asking each in turn, with the
 * regions bucketed by their bounds so a point asks only those over its cell. Every region must
 * keep its points within its bounds, as the shapes in this file do.
 */
function anyOf(rs: readonly Region[]): (x: number, y: number) => boolean {
  const every = (x: number, y: number): boolean => rs.some((r) => r.contains(x, y));
  if (rs.length < 8) return every;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let span = 0;
  for (const r of rs) {
    const [a, b, c, d] = r.bounds;
    x0 = Math.min(x0, a);
    y0 = Math.min(y0, b);
    x1 = Math.max(x1, c);
    y1 = Math.max(y1, d);
    span += Math.max(c - a, d - b);
  }
  if (!(x1 > x0 && y1 > y0) || !Number.isFinite(x0 + y0 + x1 + y1)) return every;
  const cell = Math.max(span / rs.length, (x1 - x0) / 128, (y1 - y0) / 128, 1e-6);
  const cols = Math.max(1, Math.ceil((x1 - x0) / cell));
  const rows = Math.max(1, Math.ceil((y1 - y0) / cell));
  const grid: number[][] = Array.from({ length: cols * rows }, () => []);
  rs.forEach((r, k) => {
    const [a, b, c, d] = r.bounds;
    const i0 = Math.max(0, Math.floor((a - x0) / cell));
    const i1 = Math.min(cols - 1, Math.floor((c - x0) / cell));
    const j0 = Math.max(0, Math.floor((b - y0) / cell));
    const j1 = Math.min(rows - 1, Math.floor((d - y0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) grid[j * cols + i]!.push(k);
  });
  return (x, y) => {
    if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1)) return false;
    const i = Math.min(cols - 1, Math.floor((x - x0) / cell));
    const j = Math.min(rows - 1, Math.floor((y - y0) / cell));
    for (const k of grid[j * cols + i]!) if (rs[k]!.contains(x, y)) return true;
    return false;
  };
}

/** Keep-out boxes, typically text blocks, grown by `pad` so nothing touches them. */
export function keepOut(region: Region, boxes: readonly Box[], pad = 0): Region {
  if (!boxes.length) return region;
  const holes = boxes.map((b) => rect(b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad));
  if (holes.length < 8) return subtract(region, ...holes);
  const inHole = anyOf(holes);
  return { bounds: region.bounds, contains: (x, y) => region.contains(x, y) && !inHole(x, y) };
}
