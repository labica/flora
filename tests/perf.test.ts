import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { botanyKit, ellipse, flora, floraCache, optionsKey, toSVG } from '../src/index.ts';
import type { FloraOptions, Scene } from '../src/index.ts';

const base: FloraOptions = { width: 320, height: 260, seed: 'p/q.md', style: 'delft' };

test('the cache serves one ornament for equal options, whatever their key order', () => {
  const grow = floraCache({ max: 2 });
  const a = grow(base);
  const b = grow({ style: 'delft', seed: 'p/q.md', height: 260, width: 320, density: undefined });
  assert.equal(a, b);
  assert.equal(grow.hits, 1);
  assert.equal(a.toSVG(), flora(base).toSVG());
  assert.notEqual(grow({ ...base, seed: 2 }), a);
});

test('the cache keeps the most recently used and evicts the oldest', () => {
  const grow = floraCache({ max: 2 });
  const a = grow({ ...base, seed: 1 });
  grow({ ...base, seed: 2 });
  grow({ ...base, seed: 1 });
  grow({ ...base, seed: 3 });
  assert.equal(grow.size, 2);
  assert.equal(grow({ ...base, seed: 1 }), a);
  const misses = grow.misses;
  grow({ ...base, seed: 2 });
  assert.equal(grow.misses, misses + 1);
});

test('options holding functions are grown every time, not cached', () => {
  assert.equal(optionsKey({ ...base, region: ellipse(100, 100, 80) }), undefined);
  assert.equal(optionsKey({ ...base, kit: botanyKit(['rose'], ['fern'], { variants: 3, detail: 1 }) }), undefined);
  assert.notEqual(optionsKey({ ...base, seed: 7 }), optionsKey({ ...base, seed: '7' }));
  const grow = floraCache();
  const o = { ...base, region: ellipse(160, 130, 100) };
  assert.notEqual(grow(o), grow(o));
  assert.equal(grow.size, 0);
});

test('an ornament remembers its last SVG and data URL, and they match a fresh render', () => {
  const art = flora(base);
  const fresh = flora(base);
  assert.equal(art.toSVG(), art.toSVG());
  assert.equal(art.toSVG({ title: 't' }), fresh.toSVG({ title: 't' }));
  assert.equal(art.toDataURL(), fresh.toDataURL());
  assert.equal(art.toSVG(), fresh.toSVG());
  assert.equal(art.toDataURL({ tolerance: 0.3 }), fresh.toDataURL({ tolerance: 0.3 }));
});

test('lod keeps the shapes and viewBox, shows them smaller and writes less', () => {
  const art = flora({ ...base, width: 640, height: 520 });
  const full = art.toSVG();
  const thumb = art.toSVG({ lod: 0.25 });
  assert.match(thumb, /viewBox="0 0 640 520" width="160" height="130"/);
  assert.ok(thumb.length < full.length * 0.6, `${thumb.length} vs ${full.length}`);
  assert.equal(art.toSVG({ lod: 1 }), full);
  // Given options win over the ones lod picks.
  assert.equal(art.toSVG({ lod: 0.25, tolerance: 0.08, precision: 1, minSize: 0 }).replace(/width="160" height="130"/, 'width="640" height="520"'), full);
});

test('precision 0 writes whole pixels', () => {
  const svg = flora(base).toSVG({ precision: 0 });
  const paths = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(paths.length > 10);
  for (const d of paths) assert.doesNotMatch(d, /\./);
});

test('minSize drops only small shapes', () => {
  const art = flora({ ...base, style: 'sketch' });
  const count = (s: string): number => (s.match(/<(path|use) /g) ?? []).length;
  assert.ok(count(art.toSVG({ minSize: 3 })) < count(art.toSVG()));
  assert.equal(art.toSVG({ minSize: 0 }), art.toSVG());
});

test('a scene is plain data: it survives structured cloning, as postMessage does', () => {
  const art = flora(base);
  const copy = structuredClone(art.scene) as Scene;
  assert.equal(toSVG(copy, { idPrefix: 'x' }), toSVG(art.scene, { idPrefix: 'x' }));
});

test('flora grows in a worker thread without a DOM, the same as here', async () => {
  const o: FloraOptions = { width: 300, height: 240, seed: 'w.md', style: 'morris' };
  const out = await new Promise<{ svg: string; scene: Scene; hasDocument: boolean }>((resolve, reject) => {
    const w = new Worker(new URL('./worker-entry.ts', import.meta.url), { workerData: o });
    w.once('message', (m) => {
      resolve(m);
      void w.terminate();
    });
    w.once('error', reject);
  });
  assert.equal(out.hasDocument, false);
  assert.equal(out.svg, flora(o).toSVG());
  assert.equal(toSVG(out.scene, { idPrefix: 'x' }), toSVG(flora(o).scene, { idPrefix: 'x' }));
});
