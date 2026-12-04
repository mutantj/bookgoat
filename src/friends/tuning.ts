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
  /** The most matches kept at once. A new match past this drops the oldest finished one. */
  maxMatches: 20,

  /** The bot that can take Player 2's seat. */
  bot: {
    name: 'Bot',
    /**
     * How strong the bot plays, weakest first: the longest word it plays, the most common word-list sections it knows
     * (src/data/botwords.txt: 10 is everyday words, 50 is rare ones), and how many of its best words it picks from at
     * random (1 = always its best).
     */
    steps: [
      { maxLength: 3, sizes: 10, top: 5 },
      { maxLength: 4, sizes: 10, top: 4 },
      { maxLength: 4, sizes: 20, top: 3 },
      { maxLength: 5, sizes: 20, top: 3 },
      { maxLength: 5, sizes: 35, top: 2 },
      { maxLength: 6, sizes: 35, top: 2 },
      { maxLength: 7, sizes: 40, top: 1 },
      { maxLength: 8, sizes: 50, top: 1 },
    ],
    /** Levels across matches. A match at level L starts at step L; beating it makes the next match a level harder. */
    levels: 5,
    /** Within a match, the bot plays one step stronger every this many rounds, up to the last step. */
    roundsPerStep: 2,
    /** How long it thinks before spelling, and the gap between its letters going into the word bar (ms). */
    thinkMs: 900,
    letterMs: 220,
    /** Its goat, from the goat creator's parts, so it never looks like a copy of yours. */
    look: { horns: 'tall', eyes: 'big', mouth: 'grin', ears: 'perky', hair: 'tuft', accessory: 'none', fur: 'grey', voice: 'high', name: 'Bot' },
  },
};
