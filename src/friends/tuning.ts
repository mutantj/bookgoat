// Every Friends number in one place, for tuning by playing. Letter values, length multipliers, gems and their
// multipliers come from Adventure's TUNING (src/adventure/tuning.ts), so a word scores the same points in both modes.

export const FRIENDS = {
  /** The shared board, the same size as Adventure's. */
  cols: 4,
  rows: 4,
  /** Each player's health at the start. A round's damage is the difference between the two words' points. */
  hp: 20,
  /** How far the second goat's colours are turned round the colour wheel, to tell the two apart. */
  rivalHue: 150,
};
