/** Stable looks for things that have a name: a file, a folder, a document, a user. */
import { SPECIES_NAMES } from './botany/species.ts';
import { hashString } from './core/rng.ts';
import type { FloraOptions } from './flora.ts';
import type { PaletteName } from './palette.ts';
import type { StyleName } from './styles.ts';

// Frozen: a key's look must not change when styles or palettes are added later.
const STYLE_NAMES: readonly StyleName[] = ['delft', 'morris', 'minhwa', 'najeon', 'illuminated', 'cathedral', 'cloisonne', 'herbarium', 'sampler', 'paperGarden', 'nightGarden', 'ukiyo', 'risograph', 'goryeo', 'sketch'];
const PALETTE_NAMES: readonly PaletteName[] = ['cobalt', 'garden', 'morris', 'minhwa', 'ukiyo', 'autumn', 'dusk', 'pastel', 'rouge', 'sepia', 'jade', 'riso', 'mono'];

/**
 * Options that are always the same for a key and differ between keys. Pass a parent folder as
 * `family` so that siblings share a style and palette and read as one garden.
 */
export function identity(key: string, family?: string): Pick<FloraOptions, 'seed' | 'style' | 'palette' | 'flowers'> {
  const h = hashString(key);
  const f = hashString(family ?? key);
  const names = PALETTE_NAMES;
  const a = SPECIES_NAMES[h % SPECIES_NAMES.length]!;
  const b = SPECIES_NAMES[(h >>> 8) % SPECIES_NAMES.length]!;
  return { seed: key, style: STYLE_NAMES[f % STYLE_NAMES.length]!, palette: names[(f >>> 8) % names.length]!, flowers: [a, b] };
}
