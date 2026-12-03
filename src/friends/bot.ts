// The Friends bot: it takes Player 2's seat and picks a word from the shared board like a person would, without
// seeing Player 1's word. It starts out with short everyday words and learns longer, rarer ones as it gets stronger,
// both across matches (its level) and within a match (a step stronger every few rounds). Numbers are in FRIENDS.bot.
import botWordsText from '../data/botwords.txt?raw';
import type { Pos } from '../engine/board';
import { Rng } from '../engine/rng';
import { TUNING } from '../adventure/tuning';
import { damageFor, tileForLetter, type Match } from './rules';
import { FRIENDS } from './tuning';

export type BotStep = (typeof FRIENDS.bot.steps)[number];

/** A word as board tiles spell it: "qu" is one token, because the board has a Qu tile and no Q. */
const tokens = (word: string) => word.replace(/qu/g, 'Q');

/** The word list's sections, most common first: each word with its tokens, or none if the board can't spell it (a q without u). */
const SECTIONS: { size: number; words: { word: string; tokens: string }[] }[] = [];
for (const line of botWordsText.split(/\r?\n/)) {
  const head = /^# (\d+)$/.exec(line);
  if (head) SECTIONS.push({ size: Number(head[1]), words: [] });
  else if (line && SECTIONS.length) {
    const t = tokens(line);
    if (!t.includes('q')) SECTIONS.at(-1)!.words.push({ word: line, tokens: t });
  }
}

/** The step the bot plays at in a match of this level, `round` rounds in (0 for the first). */
export function botStep(level: number, round: number): BotStep {
  const steps = FRIENDS.bot.steps;
  const at = level - 1 + Math.floor(round / FRIENDS.bot.roundsPerStep);
  return steps[Math.max(0, Math.min(steps.length - 1, at))];
}

/** How many of each token the board has. */
function boardCounts(m: Match): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of m.board.flat()) {
    const k = t.letter === 'Qu' ? 'Q' : t.letter.toLowerCase();
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

function canSpell(word: string, counts: Map<string, number>): boolean {
  const need = new Map<string, number>();
  for (const ch of word) {
    const n = (need.get(ch) ?? 0) + 1;
    if (n > (counts.get(ch) ?? 0)) return false;
    need.set(ch, n);
  }
  return true;
}

/** The words the bot can spell from the board, from sections up to `sizes` and at most `maxLength` letters, best first. */
function candidates(m: Match, sizes: number, maxLength: number) {
  const counts = boardCounts(m);
  const found: { word: string; tiles: Pos[]; points: number }[] = [];
  for (const section of SECTIONS) {
    if (section.size > sizes) break;
    for (const w of section.words) {
      if (w.word.length < TUNING.minWordLength || w.word.length > maxLength || !canSpell(w.tokens, counts)) continue;
      // Its own gems first, then plain tiles, and Player 1's gems only when nothing else will do.
      const tiles: Pos[] = [];
      for (const ch of w.tokens) tiles.push(tileForLetter(m.board, ch === 'Q' ? 'qu' : ch, 1, tiles)!);
      found.push({ word: w.word, tiles, points: damageFor(tiles.map((p) => m.board[p.c][p.r]), 1).total });
    }
  }
  // Best first; between equal words, the one that breaks fewer of Player 1's gems, then a-z so the order never wobbles.
  const breaks = (tiles: Pos[]) => tiles.filter((p) => m.board[p.c][p.r].kind !== 'normal' && m.board[p.c][p.r].owner !== 1).length;
  return found.sort((a, b) => b.points - a.points || breaks(a.tiles) - breaks(b.tiles) || a.word.localeCompare(b.word));
}

/**
 * The bot's word this round, as board positions, or null if it can't find one. It picks at random among its `top`
 * best words, using its own random seeded from the match, so it never changes how the board refills. If it knows no
 * word the board can spell, it reaches for rarer words, then for longer ones.
 */
export function botWord(m: Match, step: BotStep): { word: string; tiles: Pos[] } | null {
  const last = SECTIONS.at(-1)?.size ?? 0;
  for (const [sizes, maxLength] of [
    [step.sizes, step.maxLength],
    [last, step.maxLength],
    [last, FRIENDS.cols * FRIENDS.rows],
  ]) {
    const found = candidates(m, sizes, maxLength);
    if (!found.length) continue;
    const rng = new Rng((m.rng ^ Math.imul(m.round + 1, 0x9e3779b1)) >>> 0);
    const choice = found[rng.int(Math.min(step.top, found.length))];
    return { word: choice.word, tiles: choice.tiles };
  }
  return null;
}
