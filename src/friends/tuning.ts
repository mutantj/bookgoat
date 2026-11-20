// Every Friends number in one place, for tuning by playing. Letter values, length multipliers, gems and their
// multipliers come from Adventure's TUNING (src/adventure/tuning.ts), so a word does the same damage in both modes.
import type { GemKind } from '../engine/rules';

export const FRIENDS = {
  /** The shared board. Two players use it up faster than one, so it's a column wider than Adventure's 4×4. */
  cols: 5,
  rows: 4,
  /** Each player's health at the start. Adventure words do about 4–20 damage, so this is about 6–10 words each. */
  hp: 60,
  /** Going first means a fresh board, so the second player starts with a gem of their own (null for none). */
  secondPlayerGem: 'green' as GemKind | null,
  /** How far the second goat's colours are turned round the colour wheel, to tell the two apart. */
  rivalHue: 150,
};
