/**
 * What the growth engine grows. The engine decides where things go (stems along the region's
 * skeleton, heroes into the largest holes, side pieces at stem nodes, fillers in what is left); a
 * kit decides what they look like. Botany is the default kit. See docs/GENERALIZE.md.
 *
 * Hooks that pick a variety take the engine's stream first and return a builder. The split keeps
 * the order of random draws the engine had before kits existed, so a seed's output is unchanged.
 */
import { lerp, ribbon } from '../core/geom.ts';
import type { Pt } from '../core/geom.ts';
import type { Rng } from '../core/rng.ts';
import { buildFlower } from '../botany/flower.ts';
import { bud, buildLeaf, tendril } from '../botany/leaf.ts';
import type { Part } from '../botany/part.ts';
import { resolveSpecies } from '../botany/species.ts';
import type { FlowerRef } from '../botany/species.ts';
import { buildSpray } from '../botany/spray.ts';
import type { SprayKind } from '../botany/spray.ts';

export interface Hero {
  parts: Part[];
  /** Where a branch joins, arriving along `facing`. */
  anchor: Pt;
}

/** A caller's choice for one hero, as in `PlantedBloom`. */
export interface HeroChoice {
  /** Index into the kit's own list of heroes. */
  index?: number;
  /** Palette bloom ink. */
  variant?: number;
}

/** Builds side pieces once a variety is picked. `key` names a sub-stream. */
export type SideBuilder = (key: string | number, at: Pt, dir: number, size: number) => Part[];

export interface FillerBuilder {
  /** A piece hung straight off the stem, like a leaflet. */
  leaf(at: Pt, dir: number, size: number): Part[];
  /** A small mark at the end of a stalk, like a bud. */
  knob(at: Pt, dir: number, size: number): Part[];
  /** A loose curl off the stem, like a tendril. */
  curl(at: Pt, dir: number, size: number): Part[];
}

export interface Kit {
  readonly name: string;
  /**
   * A kit that keeps state while it grows (such as which heroes it has used) clears it here. The
   * engine calls it at the start of every ornament, so the same options always give the same
   * result even when one kit object is reused, and a kit spread with overrides keeps them.
   */
  reset?(): void;
  /** Parts drawn along a stem line; the engine keeps the line itself for layout. */
  stem(line: readonly Pt[], w0: number, w1: number): Part[];
  /** The main motif of radius R at c, pointing along `facing`. */
  hero(r: Rng, c: Pt, R: number, facing: number, choice?: HeroChoice): Hero;
  /** Picks a side-piece variety; the builder makes pieces at stem nodes. */
  side(r: Rng, emblem?: boolean): SideBuilder;
  /** A mid-sized motif on its own branch, or undefined for none. */
  spray?(r: Rng, base: Pt, dir: number, size: number): Part[];
  /** Picks a filler variety. */
  filler(r: Rng): FillerBuilder;
}

export interface KitContext {
  /** How many palette bloom inks there are. */
  variants: number;
  detail: number;
}

export function stemPart(line: readonly Pt[], w0: number, w1: number): Part {
  return {
    kind: 'stem',
    outline: ribbon(line, (t) => lerp(w0, w1, t)),
    axis: [line[0]!, line[line.length - 1]!],
    size: w0 * 2,
    ink: 'stem',
    variant: 0,
    shade: 0,
    rib: line,
    widths: [w0, w1],
  };
}

export function botanyKit(flowers: readonly FlowerRef[], sprays: readonly SprayKind[], c: KitContext): Kit {
  const species = flowers.map(resolveSpecies);
  const variant = (r: Rng): number => r.int(0, Math.max(0, c.variants - 1));
  return {
    name: 'botany',
    stem: (line, w0, w1) => [stemPart(line, w0, w1)],
    hero(r, at, R, facing, choice) {
      const sp = choice?.index !== undefined ? species[choice.index % species.length]! : r.pick(species);
      const tilt = r.range(sp.tilt[0], sp.tilt[1]);
      const v = choice?.variant ?? variant(r);
      return buildFlower(sp, r, at, R, facing, tilt, v, c.detail);
    },
    side(r, emblem = false) {
      const leaf = r.pick(species).leaf;
      if (emblem) {
        const kind = leaf === 'fern' || leaf === 'feather' ? 'ovate' : leaf;
        return (key, at, dir, size) => buildLeaf(r.fork(key), at, dir, size, kind);
      }
      return (key, at, dir, size) => buildLeaf(r.fork(key), at, dir, size, leaf, r.chance(0.5));
    },
    spray: sprays.length
      ? (r, base, dir, size) => {
          const kind = r.pick(sprays);
          return buildSpray(kind, r, base, dir, size, variant(r));
        }
      : undefined,
    filler(r) {
      const sp = r.pick(species);
      return {
        leaf: (at, dir, size) => buildLeaf(r, at, dir, size, sp.leaf),
        knob: (at, dir, size) => bud(r, at, dir, size, variant(r)),
        curl: (at, dir, size) => [tendril(r, at, dir, size)],
      };
    },
  };
}
