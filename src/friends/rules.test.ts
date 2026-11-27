import { describe, expect, it } from 'vitest';
import type { Pos, Tile } from '../engine/board';
import { TUNING } from '../adventure/tuning';
import { damageFor, lockIn, newMatch, resolveRound, swapLetters, tileForLetter, type Match } from './rules';
import { FRIENDS } from './tuning';

let nextId = 1000;
const tile = (letter: string, kind: Tile['kind'] = 'normal', owner?: number): Tile => ({ id: nextId++, letter, kind, owner });

/** A match whose board reads `rows` (top row first), so words can be picked by position. */
function matchWith(rows: string[], seed = 1): Match {
  const m = newMatch(seed);
  rows.forEach((row, r) => [...row].forEach((letter, c) => (m.board[c][r] = tile(letter))));
  return m;
}
/** The places of `word` along row `r`, from column `from`. */
const along = (r: number, word: string, from = 0): Pos[] => [...word].map((_, i) => ({ c: from + i, r }));

const points = (word: string, length = word.length) =>
  Math.round([...word.toUpperCase()].reduce((s, l) => s + (TUNING.letterDamage[l] ?? 1), 0) * TUNING.lengthMultiplier[length]);

describe('friends match', () => {
  it('starts with a full 4×4 board, full health, no gems and Player 1 to pick', () => {
    const m = newMatch(42);
    expect(m.board).toHaveLength(FRIENDS.cols);
    expect(m.board.every((col) => col.length === FRIENDS.rows)).toBe(true);
    expect(m.hp).toEqual([FRIENDS.hp, FRIENDS.hp]);
    expect(m.board.flat().every((t) => t.kind === 'normal')).toBe(true);
    expect(m.seat).toBe(0);
  });

  it('builds the same board from the same seed', () => {
    expect(newMatch(99).board).toEqual(newMatch(99).board);
  });

  it("counts a gem's bonus only for the player who made it", () => {
    const word = [tile('G', 'gold', 0), tile('O'), tile('A'), tile('T')];
    const plain = damageFor([tile('G'), tile('O'), tile('A'), tile('T')], 0).total;
    expect(damageFor(word, 0).total).toBe(Math.round(4 * TUNING.lengthMultiplier[4] * TUNING.gemMultiplier.gold));
    expect(damageFor(word, 1).total).toBe(plain);
    expect(damageFor(word, 1).math).not.toContain('gem');
  });

  it("keeps Player 1's word until Player 2 has picked, and does no damage yet", () => {
    const m = matchWith(['GOAT', 'XXXX', 'XXXX', 'XXXX']);
    expect(lockIn(m, along(0, 'goat'))).toBeNull();
    expect(m.seat).toBe(1);
    expect(m.pending).toEqual(along(0, 'goat'));
    expect(m.hp).toEqual([FRIENDS.hp, FRIENDS.hp]);
  });

  it('hurts the player with fewer points by the difference', () => {
    const m = matchWith(['GOAT', 'TEA ', 'XXXX', 'XXXX']);
    lockIn(m, along(1, 'tea'));
    const round = lockIn(m, along(0, 'goat'))!;
    const gap = points('goat') - points('tea');
    expect(round.result).toMatchObject({ words: ['tea', 'goat'], points: [points('tea'), points('goat')], hurt: 0, damage: gap });
    expect(m.hp).toEqual([FRIENDS.hp - gap, FRIENDS.hp]);
    expect(m.seat).toBe(0);
    expect(m.pending).toBeUndefined();
    expect(m.round).toBe(1);
  });

  it('does no damage when both words are worth the same, whether or not they are the same word', () => {
    const m = matchWith(['GOAT', 'XXXX', 'XXXX', 'XXXX']);
    expect(resolveRound(m, along(0, 'goat'), along(0, 'goat')).result).toMatchObject({ hurt: null, damage: 0 });
    const n = matchWith(['TEA ', 'EAT ', 'XXXX', 'XXXX']);
    expect(resolveRound(n, along(0, 'tea'), along(1, 'eat')).result).toMatchObject({ hurt: null, damage: 0 });
    expect(n.hp).toEqual([FRIENDS.hp, FRIENDS.hp]);
  });

  it("hurts the other player when the same word is worth more because of a player's own gem", () => {
    const m = matchWith(['GOAT', 'XXXX', 'XXXX', 'XXXX']);
    m.board[0][0] = tile('G', 'gold', 1);
    const { result } = resolveRound(m, along(0, 'goat'), along(0, 'goat'));
    expect(result.points[1]).toBeGreaterThan(result.points[0]);
    expect(result).toMatchObject({ hurt: 0, damage: result.points[1] - result.points[0] });
  });

  it('makes the gems after the words are compared, one for each long word, owned by its player', () => {
    const m = matchWith(['HORS', 'EXXX', 'STAR', 'EXXX']);
    const horse: Pos[] = [...along(0, 'hors'), { c: 0, r: 1 }];
    const stare: Pos[] = [...along(2, 'star'), { c: 0, r: 3 }];
    const { result, created } = resolveRound(m, horse, stare);
    expect(result.points).toEqual([points('horse'), points('stare')]); // no gem bonus this round
    expect(result.gems).toEqual(['green', 'green']);
    const gems = created.filter((t) => t.kind !== 'normal');
    expect(gems.map((t) => t.owner).sort()).toEqual([0, 1]);
  });

  it('takes every used tile off the board once, even one both words used', () => {
    const m = matchWith(['GOAT', 'XXXX', 'XXXX', 'XXXX']);
    const before = new Set(m.board.flat().map((t) => t.id));
    const goat = along(0, 'goat');
    const oat = along(0, 'oat', 1);
    const { created } = resolveRound(m, goat, oat);
    expect(created).toHaveLength(4);
    expect(m.board.flat().filter((t) => !before.has(t.id))).toHaveLength(4);
  });

  it("breaks the other player's gem when it is used as a plain letter", () => {
    const m = matchWith(['GOAT', 'TEA ', 'XXXX', 'XXXX']);
    m.board[0][0] = tile('G', 'diamond', 1);
    const theirs = m.board[0][0];
    const { result } = resolveRound(m, along(0, 'goat'), along(1, 'tea'));
    expect(result.points[0]).toBe(points('goat'));
    expect(m.board.flat()).not.toContain(theirs);
  });

  it('ends the match when a player runs out of health', () => {
    const m = matchWith(['GOAT', 'TEA ', 'XXXX', 'XXXX']);
    m.hp[1] = 1;
    resolveRound(m, along(0, 'goat'), along(1, 'tea'));
    expect(m.hp[1]).toBe(0);
    expect(m.winner).toBe(0);
  });

  it('carries on the same after a save in the middle of a round', () => {
    const a = matchWith(['GOAT', 'TEA ', 'XXXX', 'XXXX'], 11);
    lockIn(a, along(0, 'goat'));
    const b: Match = JSON.parse(JSON.stringify(a));
    lockIn(a, along(1, 'tea'));
    lockIn(b, along(1, 'tea'));
    expect(b).toEqual(a);
  });

  it('swaps every letter but the gems and starts the round again', () => {
    const m = newMatch(13);
    m.board[1][1] = tile('Z', 'gold', 0);
    const gem = m.board[1][1];
    lockIn(m, [{ c: 0, r: 0 }]);
    const created = swapLetters(m);
    expect(created).toHaveLength(FRIENDS.cols * FRIENDS.rows - 1);
    expect(m.board.flat()).toContain(gem);
    expect(m.seat).toBe(0);
    expect(m.pending).toBeUndefined();
  });

  it("picks a typed letter from a plain tile or your own gem before the other player's gem", () => {
    const m = matchWith(['XXXX', 'XXXX', 'XXXX', 'XXXX']);
    m.board[0][0] = tile('E', 'gold', 1);
    m.board[1][0] = tile('E');
    m.board[2][0] = tile('E', 'green', 0);
    expect(tileForLetter(m.board, 'e', 0, [])).toEqual({ c: 2, r: 0 });
    expect(tileForLetter(m.board, 'e', 0, [{ c: 2, r: 0 }])).toEqual({ c: 1, r: 0 });
    expect(tileForLetter(m.board, 'e', 0, [{ c: 2, r: 0 }, { c: 1, r: 0 }])).toEqual({ c: 0, r: 0 });
    expect(tileForLetter(m.board, 'q', 0, [])).toBeNull();
  });
});
