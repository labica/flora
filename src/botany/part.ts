/**
 * The semantic geometry of a plant. As in Wong et al. (1998), making the structure and rendering
 * it are separate steps: botany emits Parts, and any material can paint any Part.
 */
import type { Pt } from '../core/geom.ts';

/** Plant names, plus `motif` for anything a non-botanical kit makes. */
export type PartKind = 'petal' | 'sepal' | 'leaf' | 'stem' | 'disc' | 'floret' | 'filament' | 'anther' | 'bud' | 'berry' | 'tendril' | 'motif';

/**
 * How a material should treat a part that is not a plant: `body` as a petal (a lit, filled shape),
 * `line` as a stem (a thin open ribbon), `dot` as a floret (a small flat mark). Plant parts leave it
 * out and are painted by `kind` as before.
 */
/** `area` is a large flat shape, such as a band of sea: one wash, no petal light. */
export type PartRole = 'body' | 'line' | 'dot' | 'area';

/** Which palette ink paints a part. */
export type Ink = 'bloom' | 'heart' | 'leaf' | 'stem' | 'gold';

export interface Part {
  kind: PartKind;
  role?: PartRole;
  outline: readonly Pt[];
  /** Base to tip, used for gradients and stitch direction. */
  axis: readonly [Pt, Pt];
  /** Characteristic size in pixels, used for level of detail. */
  size: number;
  ink: Ink;
  /** Index into the palette's bloom inks. */
  variant: number;
  /** -1 in shadow (back of a petal), 0 neutral, 1 catching light. */
  shade: number;
  /** Lines that follow the surface: petal rays, leaf side veins. */
  veins?: readonly (readonly Pt[])[];
  /** Spine: leaf midrib or stem centreline. */
  rib?: readonly Pt[];
  /** A flower's eye. Petals paint their light toward it. */
  eye?: Pt;
  /** Many tiny shapes painted as one, such as the seeds of a disc. */
  cluster?: readonly (readonly Pt[])[];
  /** True for parts drawn as an open tapered line. */
  open?: boolean;
  /** Half-width of a stem at its start and end. */
  widths?: readonly [number, number];
  /** Corners stay corners: the outline is drawn as straight segments, not a smooth curve. */
  sharp?: boolean;
  /**
   * For an area: the stretches of its outline that are real edges, to be stroked by materials
   * that outline areas. Left out, the whole outline is. A tile's cut edge is not a real edge.
   */
  strokes?: readonly (readonly Pt[])[];
}

export function mapPart(p: Part, fn: (pts: readonly Pt[]) => Pt[]): Part {
  const axis = fn(p.axis);
  return {
    ...p,
    outline: fn(p.outline),
    axis: [axis[0]!, axis[1]!],
    veins: p.veins?.map(fn),
    rib: p.rib ? fn(p.rib) : undefined,
    eye: p.eye ? fn([p.eye])[0] : undefined,
    cluster: p.cluster?.map(fn),
    ...(p.strokes ? { strokes: p.strokes.map(fn) } : {}),
  };
}
