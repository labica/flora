/**
 * Reuse of finished ornaments. The same seed and options always grow the same ornament, so an app
 * that shows one in several places (a list, a preview, a page) can grow it once.
 */
import { flora } from './flora.ts';
import type { Art, FloraOptions } from './flora.ts';

export interface FloraCache {
  /** The ornament for these options: from the cache when the same options were asked for before. */
  (options: FloraOptions): Art;
  readonly size: number;
  /** Times an ornament was served from the cache, and grown. */
  readonly hits: number;
  readonly misses: number;
  clear(): void;
}

/**
 * A text key for options made of plain data, with object keys sorted so their order does not
 * matter; undefined for options holding functions (a custom kit, material or region), which have
 * no stable identity as text. Those are grown every time.
 */
export function optionsKey(options: FloraOptions): string | undefined {
  let ok = true;
  const norm = (v: unknown): unknown => {
    if (!ok) return null;
    if (typeof v === 'function') {
      ok = false;
      return null;
    }
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) {
        const x = (v as Record<string, unknown>)[k];
        if (x !== undefined) out[k] = norm(x);
      }
      return out;
    }
    return v;
  };
  const key = JSON.stringify(norm(options));
  return ok ? key : undefined;
}

/**
 * A memoised `flora`, keeping the `max` most recently used ornaments (default 32).
 * The returned `Art` is shared between callers: read its scene, do not change it.
 *   const grow = floraCache({ max: 64 });
 *   grow({ width: 88, height: 88, seed: path, style: 'delft' }).toDataURL();
 */
export function floraCache(config: { max?: number } = {}): FloraCache {
  const max = Math.max(1, config.max ?? 32);
  const map = new Map<string, Art>();
  let hits = 0;
  let misses = 0;
  const get = ((options: FloraOptions): Art => {
    const key = optionsKey(options);
    if (key === undefined) {
      misses++;
      return flora(options);
    }
    const hit = map.get(key);
    if (hit) {
      hits++;
      // Most recently used goes last.
      map.delete(key);
      map.set(key, hit);
      return hit;
    }
    misses++;
    const art = flora(options);
    map.set(key, art);
    if (map.size > max) map.delete(map.keys().next().value!);
    return art;
  }) as FloraCache;
  Object.defineProperties(get, {
    size: { get: () => map.size },
    hits: { get: () => hits },
    misses: { get: () => misses },
  });
  get.clear = (): void => {
    map.clear();
    hits = 0;
    misses = 0;
  };
  return get;
}
