/**
 * The free-space field. Wong et al. keep a low-resolution buffer and its medial axis to find the
 * largest empty circle; here each cell stores its exact distance to the nearest obstacle, which
 * gives the same circle, and placing a proxy only touches nearby cells.
 */
import type { Pt } from '../core/geom.ts';
import type { Region } from './region.ts';

export interface Circle {
  x: number;
  y: number;
  r: number;
}

/** 1-D squared distance transform (Felzenszwalb & Huttenlocher, 2012). */
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = 0;
    for (;;) {
      const p = v[k]!;
      s = (f[q]! + q * q - f[p]! - p * p) / (2 * q - 2 * p);
      if (s > z[k]!) break;
      k--;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    const p = v[k]!;
    d[q] = (q - p) * (q - p) + f[p]!;
  }
}

/**
 * Cells ranked for `largest`: a binary max-heap on (free radius, then lower index first, which is
 * scan order). Each entry keeps the radius it was pushed with; an entry whose cell has since been
 * lowered is stale and dropped, the cell having been pushed again with its new radius.
 */
class Rank {
  r = new Float64Array(1024);
  k = new Int32Array(1024);
  size = 0;
  readonly limit: number;
  readonly excluded: readonly Circle[];
  /** The exclude list as it stood at the last call. */
  seen: readonly Circle[] = [];
  constructor(limit: number, excluded: readonly Circle[]) {
    this.limit = limit;
    this.excluded = excluded;
  }

  private before(a: number, b: number): boolean {
    const ra = this.r[a]!;
    const rb = this.r[b]!;
    return ra > rb || (ra === rb && this.k[a]! < this.k[b]!);
  }

  private swap(a: number, b: number): void {
    const r = this.r[a]!;
    const k = this.k[a]!;
    this.r[a] = this.r[b]!;
    this.k[a] = this.k[b]!;
    this.r[b] = r;
    this.k[b] = k;
  }

  /** Appends without ordering; call heapify before use. */
  add(r: number, k: number): void {
    if (this.size === this.r.length) {
      const r2 = new Float64Array(this.size * 2);
      const k2 = new Int32Array(this.size * 2);
      r2.set(this.r);
      k2.set(this.k);
      this.r = r2;
      this.k = k2;
    }
    this.r[this.size] = r;
    this.k[this.size] = k;
    this.size++;
  }

  push(r: number, k: number): void {
    this.add(r, k);
    let i = this.size - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.before(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }

  heapify(): void {
    for (let i = (this.size >> 1) - 1; i >= 0; i--) this.down(i);
  }

  pop(): void {
    this.size--;
    if (this.size > 0) {
      this.r[0] = this.r[this.size]!;
      this.k[0] = this.k[this.size]!;
      this.down(0);
    }
  }

  private down(i: number): void {
    for (;;) {
      const a = 2 * i + 1;
      if (a >= this.size) return;
      const b = a + 1;
      const c = b < this.size && this.before(b, a) ? b : a;
      if (!this.before(c, i)) return;
      this.swap(c, i);
      i = c;
    }
  }
}

/**
 * An upper bound on a grid's values per square tile of cells, so `lower` can pass over a tile
 * that holds nothing it could lower. Grids only go down, so a bound kept from before still holds;
 * a tile whose cells changed is measured again when next asked. NaN cells are left out of the
 * bound, as the cell test skips them anyway.
 */
const TILE = 8;
class Tiles {
  readonly tcols: number;
  readonly max: Float64Array;
  readonly stale: Uint8Array;
  readonly grid: Float32Array;
  readonly cols: number;
  readonly rows: number;
  constructor(grid: Float32Array, cols: number, rows: number) {
    this.grid = grid;
    this.cols = cols;
    this.rows = rows;
    this.tcols = Math.ceil(cols / TILE);
    const n = this.tcols * Math.ceil(rows / TILE);
    this.max = new Float64Array(n);
    this.stale = new Uint8Array(n).fill(1);
  }

  /** Marks every tile to be measured again (after the grid was written outside `lower`). */
  reset(): void {
    this.stale.fill(1);
  }

  bound(ti: number, tj: number): number {
    const t = tj * this.tcols + ti;
    if (this.stale[t]) {
      let m = -Infinity;
      const i1 = Math.min(this.cols, (ti + 1) * TILE);
      const j1 = Math.min(this.rows, (tj + 1) * TILE);
      for (let j = tj * TILE; j < j1; j++) {
        const row = j * this.cols;
        for (let i = ti * TILE; i < i1; i++) {
          const v = this.grid[row + i]!;
          if (v > m) m = v;
        }
      }
      this.max[t] = m;
      this.stale[t] = 0;
    }
    return this.max[t]!;
  }
}

export interface FieldOptions {
  wrapX?: boolean;
  wrapY?: boolean;
}

export class Field {
  readonly cols: number;
  readonly rows: number;
  readonly cell: number;
  readonly x0: number;
  readonly y0: number;
  readonly width: number;
  readonly height: number;
  readonly wrapX: boolean;
  readonly wrapY: boolean;
  readonly free: Float32Array;
  readonly inside: Uint8Array;
  /** Distance to the nearest stem, for the "within reach" test. */
  readonly reach: Float32Array;
  /** The ranking `largest` keeps between calls, and the cells lowered since it was brought up to date. */
  private rank: Rank | null = null;
  private dirty: number[] | null = null;
  private readonly freeTiles: Tiles;
  private readonly reachTiles: Tiles;

  constructor(region: Region, cell: number, options: FieldOptions = {}) {
    const [x0, y0, x1, y1] = region.bounds;
    this.x0 = x0;
    this.y0 = y0;
    this.width = x1 - x0;
    this.height = y1 - y0;
    this.cell = cell;
    this.cols = Math.max(2, Math.ceil(this.width / cell));
    this.rows = Math.max(2, Math.ceil(this.height / cell));
    this.wrapX = !!options.wrapX;
    this.wrapY = !!options.wrapY;
    const n = this.cols * this.rows;
    this.free = new Float32Array(n);
    this.reach = new Float32Array(n).fill(Infinity);
    this.inside = new Uint8Array(n);
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        this.inside[j * this.cols + i] = region.contains(x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell) ? 1 : 0;
      }
    }
    this.initDistances();
    this.freeTiles = new Tiles(this.free, this.cols, this.rows);
    this.reachTiles = new Tiles(this.reach, this.cols, this.rows);
  }

  private initDistances(): void {
    // A wrapped axis is solved on three copies, so distances run across the seam.
    const tx = this.wrapX ? 3 : 1;
    const ty = this.wrapY ? 3 : 1;
    const W = this.cols * tx + 2;
    const H = this.rows * ty + 2;
    const g = new Float64Array(W * H);
    const INF = 1e12;
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const ii = i - 1;
        const jj = j - 1;
        const out = (!this.wrapX && (ii < 0 || ii >= this.cols)) || (!this.wrapY && (jj < 0 || jj >= this.rows)) || ii < 0 || jj < 0 || ii >= this.cols * tx || jj >= this.rows * ty;
        const open = !out && this.inside[((jj % this.rows) * this.cols) + (ii % this.cols)] === 1;
        g[j * W + i] = open ? INF : 0;
      }
    }
    const m = Math.max(W, H);
    const f = new Float64Array(m);
    const d = new Float64Array(m);
    const v = new Int32Array(m);
    const z = new Float64Array(m + 1);
    for (let i = 0; i < W; i++) {
      for (let j = 0; j < H; j++) f[j] = g[j * W + i]!;
      edt1(f, H, d, v, z);
      for (let j = 0; j < H; j++) g[j * W + i] = d[j]!;
    }
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) f[i] = g[j * W + i]!;
      edt1(f, W, d, v, z);
      for (let i = 0; i < W; i++) g[j * W + i] = d[i]!;
    }
    const ox = this.wrapX ? this.cols : 0;
    const oy = this.wrapY ? this.rows : 0;
    const cap = Math.max(this.width, this.height);
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        const v2 = g[(j + oy + 1) * W + (i + ox + 1)]!;
        const r = v2 >= INF ? cap : (Math.sqrt(v2) - 0.5) * this.cell;
        this.free[j * this.cols + i] = this.inside[j * this.cols + i] ? Math.min(cap, r) : -1;
      }
    }
  }

  private wrapped(x: number, y: number): Pt {
    let px = x;
    let py = y;
    if (this.wrapX) px = this.x0 + ((((px - this.x0) % this.width) + this.width) % this.width);
    if (this.wrapY) py = this.y0 + ((((py - this.y0) % this.height) + this.height) % this.height);
    return [px, py];
  }

  index(x: number, y: number): number {
    const [px, py] = this.wrapped(x, y);
    const i = Math.floor((px - this.x0) / this.cell);
    const j = Math.floor((py - this.y0) / this.cell);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return -1;
    return j * this.cols + i;
  }

  /** Free radius at a point; negative outside the region. */
  at(x: number, y: number): number {
    const i = this.index(x, y);
    return i < 0 ? -1 : this.free[i]!;
  }

  gradient(x: number, y: number, h = this.cell * 2): Pt {
    const dx = this.at(x + h, y) - this.at(x - h, y);
    const dy = this.at(x, y + h) - this.at(x, y - h);
    const l = Math.hypot(dx, dy);
    return l < 1e-6 ? [0, 0] : [dx / l, dy / l];
  }

  /**
   * Lowers `grid` to `distance - offset` wherever that is lower, over the cells within `R` of a
   * point (and of its copies across wrapped seams). Most cells already hold a lower value, so a
   * squared-distance test with a wide margin skips them; the rest are computed exactly as before,
   * with `Math.hypot`, so the stored values do not change by a bit.
   *
   * The cells go by tiles. A tile is passed over whole when the same test fails for its nearest
   * cell against the tile's largest value: distances grow away from that cell and the test only
   * gets harder as the value falls, so every cell in it would have been skipped one by one.
   */
  private lower(grid: Float32Array, x: number, y: number, R: number, offset: number): void {
    const { cell, cols, x0, y0, dirty } = this;
    const tiles = grid === this.free ? this.freeTiles : this.reachTiles;
    const nx = this.wrapX ? 3 : 1;
    const ny = this.wrapY ? 3 : 1;
    for (let a = 0; a < nx; a++) {
      const cx = x + (nx === 1 ? 0 : (a - 1) * this.width);
      const i0 = Math.max(0, Math.floor((cx - R - x0) / cell));
      const i1 = Math.min(cols - 1, Math.ceil((cx + R - x0) / cell));
      for (let b = 0; b < ny; b++) {
        const cy = y + (ny === 1 ? 0 : (b - 1) * this.height);
        const j0 = Math.max(0, Math.floor((cy - R - y0) / cell));
        const j1 = Math.min(this.rows - 1, Math.ceil((cy + R - y0) / cell));
        if (i0 > i1 || j0 > j1) continue;
        for (let tj = Math.floor(j0 / TILE); tj <= Math.floor(j1 / TILE); tj++) {
          const ja = Math.max(j0, tj * TILE);
          const jb = Math.min(j1, tj * TILE + TILE - 1);
          const dya = y0 + (ja + 0.5) * cell - cy;
          const dyb = y0 + (jb + 0.5) * cell - cy;
          const dyn = dya > 0 ? dya : dyb < 0 ? dyb : 0;
          for (let ti = Math.floor(i0 / TILE); ti <= Math.floor(i1 / TILE); ti++) {
            const ia = Math.max(i0, ti * TILE);
            const ib = Math.min(i1, ti * TILE + TILE - 1);
            const top = tiles.bound(ti, tj) + offset;
            if (!(top > 0)) continue;
            const dxa = x0 + (ia + 0.5) * cell - cx;
            const dxb = x0 + (ib + 0.5) * cell - cx;
            const dxn = dxa > 0 ? dxa : dxb < 0 ? dxb : 0;
            if (dxn * dxn + dyn * dyn > top * top * 1.000001 + 1e-6) continue;
            let changed = false;
            for (let j = ja; j <= jb; j++) {
              const dy = y0 + (j + 0.5) * cell - cy;
              const dy2 = dy * dy;
              const row = j * cols;
              for (let i = ia; i <= ib; i++) {
                const k = row + i;
                const t = grid[k]! + offset;
                if (!(t > 0)) continue;
                const dx = x0 + (i + 0.5) * cell - cx;
                if (dx * dx + dy2 > t * t * 1.000001 + 1e-6) continue;
                const v = Math.hypot(dx, dy) - offset;
                if (v < grid[k]!) {
                  grid[k] = v;
                  changed = true;
                  if (dirty) dirty.push(k);
                }
              }
            }
            if (changed) tiles.stale[tj * tiles.tcols + ti] = 1;
          }
        }
      }
    }
    // Past a whole field's worth of changes, ranking afresh is cheaper than catching up.
    if (dirty && dirty.length > this.free.length) this.forget();
  }

  private forget(): void {
    this.rank = null;
    this.dirty = null;
  }

  /** Counts every cell as within reach of a stem (layouts without stems). */
  openReach(): void {
    this.reach.fill(0);
    this.reachTiles.reset();
    this.forget();
  }

  /** Records a disc proxy. `soft` below 1 lets later elements tuck slightly under it. */
  stampDisc(x: number, y: number, r: number, soft = 0.85, influence?: number): void {
    const R = r * soft;
    const reach = influence ?? Math.max(this.width, this.height) * 0.35;
    this.lower(this.free, x, y, R + reach, R);
  }

  /** Records a line proxy of the given half-width. */
  stampLine(pts: readonly Pt[], halfWidth: number, step = this.cell): void {
    let last: Pt | null = null;
    for (const p of pts) {
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < step) continue;
      this.stampDisc(p[0], p[1], halfWidth, 1);
      last = p;
    }
    const end = pts[pts.length - 1];
    if (end) this.stampDisc(end[0], end[1], halfWidth, 1);
  }

  markReach(p: Pt, limit: number): void {
    this.lower(this.reach, p[0], p[1], limit, 0);
  }

  /** The largest empty circle within `reachLimit` of a stem, and not on the exclude list. */
  //
  // The answer is the cell of largest free radius that passes the tests (inside, within reach,
  // clear of the exclude list), the first in scan order on a tie. Fill phases ask again and again
  // while only a few cells change and the exclude list only grows, so the cells are kept ranked:
  // a cell that failed stays failed until its own values are lowered, which ranks it anew.
  largest(reachLimit: number, excluded: readonly Circle[]): Circle | null {
    const rank = this.ranked(reachLimit, excluded);
    if (!rank) return this.scan(reachLimit, excluded);
    const { free, reach, inside, cols } = this;
    while (rank.size > 0) {
      const k = rank.k[0]!;
      const r = rank.r[0]!;
      if (r !== free[k] || !inside[k] || reach[k]! > reachLimit || this.blocked(k, r, excluded)) {
        rank.pop();
        continue;
      }
      return { x: this.x0 + ((k % cols) + 0.5) * this.cell, y: this.y0 + (Math.floor(k / cols) + 0.5) * this.cell, r };
    }
    return null;
  }

  private blocked(k: number, r: number, excluded: readonly Circle[]): boolean {
    const x = this.x0 + ((k % this.cols) + 0.5) * this.cell;
    const y = this.y0 + (Math.floor(k / this.cols) + 0.5) * this.cell;
    for (const e of excluded) {
      if (Math.hypot(x - e.x, y - e.y) < Math.max(e.r, r * 0.8)) return true;
    }
    return false;
  }

  /**
   * The ranking for these arguments, brought up to date; null when the field holds a NaN, which
   * a ranking cannot order (the plain scan then answers).
   */
  private ranked(reachLimit: number, excluded: readonly Circle[]): Rank | null {
    const { free, reach, inside } = this;
    let rank = this.rank;
    // Still good only if the exclude list has just grown: the same circles in front, more after.
    let same = !!rank && Object.is(rank.limit, reachLimit) && rank.excluded === excluded && excluded.length >= rank.seen.length;
    if (rank && same) for (let i = 0; i < rank.seen.length; i++) if (excluded[i] !== rank.seen[i]) same = false;
    if (!rank || !same) {
      rank = new Rank(reachLimit, excluded);
      for (let k = 0; k < free.length; k++) {
        const r = free[k]!;
        if (r !== r) return this.forget(), null;
        if (r > -Infinity && inside[k] && !(reach[k]! > reachLimit)) rank.add(r, k);
      }
      rank.heapify();
      this.rank = rank;
      this.dirty = [];
    } else {
      for (const k of this.dirty!) {
        const r = free[k]!;
        if (r !== r) return this.forget(), null;
        if (r > -Infinity && inside[k]) rank.push(r, k);
      }
      this.dirty!.length = 0;
    }
    rank.seen = excluded.slice();
    return rank;
  }

  /** The plain search: every cell, in scan order. */
  private scan(reachLimit: number, excluded: readonly Circle[]): Circle | null {
    let best = -Infinity;
    let hit = -1;
    const { free, reach, cols, rows, inside } = this;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const r = free[k]!;
        if (r <= best || !inside[k] || reach[k]! > reachLimit) continue;
        if (this.blocked(k, r, excluded)) continue;
        best = r;
        hit = k;
      }
    }
    if (hit < 0) return null;
    return { x: this.x0 + ((hit % cols) + 0.5) * this.cell, y: this.y0 + (Math.floor(hit / cols) + 0.5) * this.cell, r: best };
  }

  /** The share of the region's area still free of any element, at clearance `r`. */
  emptiness(r: number): number {
    let open = 0;
    let all = 0;
    for (let i = 0; i < this.free.length; i++) {
      if (!this.inside[i]) continue;
      all++;
      if (this.free[i]! > r) open++;
    }
    return all ? open / all : 0;
  }
}
