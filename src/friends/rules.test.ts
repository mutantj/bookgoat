import { describe, expect, it } from 'vitest';
import type { Pos, Tile } from '../engine/board';
import { TUNING } from '../adventure/tuning';
import { damageFor, newMatch, playWord, swapLetters, tileForLetter, type Match } from './rules';
import { FRIENDS } from './tuning';

let nextId = 1000;
const tile = (letter: string, kind: Tile['kind'] = 'normal', owner?: number): Tile => ({ id: nextId++, letter, kind, owner });

/** Put `word`'s letters in the top row of the match's board, from the left. Returns their places. */
function spell(m: Match, word: string): Pos[] {
  return [...word.toUpperCase()].map((letter, c) => {
    m.board[c][0] = tile(letter);
    return { c, r: 0 };
  });
}

describe('friends match', () => {
  it('starts with a full board, full health and the first player to go', () => {
    const m = newMatch(42);
    expect(m.board).toHaveLength(FRIENDS.cols);
    expect(m.board.every((col) => col.length === FRIENDS.rows)).toBe(true);
    expect(m.hp).toEqual([FRIENDS.hp, FRIENDS.hp]);
    expect(m.seat).toBe(0);
  });

  it('gives the second player a gem of their own to start, if the tuning says so', () => {
    const gems = newMatch(7).board.flat().filter((t) => t.kind !== 'normal');
    if (!FRIENDS.secondPlayerGem) return expect(gems).toHaveLength(0);
    expect(gems).toHaveLength(1);
    expect(gems[0]).toMatchObject({ kind: FRIENDS.secondPlayerGem, owner: 1 });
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

  it("hurts the other player, then it's their turn", () => {
    const m = newMatch(1);
    const { damage } = playWord(m, spell(m, 'goat'));
    expect(damage).toBeGreaterThan(0);
    expect(m.hp).toEqual([FRIENDS.hp, FRIENDS.hp - damage]);
    expect(m.seat).toBe(1);
    expect(m.last).toMatchObject({ seat: 0, word: 'goat', damage });
  });

  it("leaves a gem that belongs to the long word's player", () => {
    const m = newMatch(3);
    m.seat = 1;
    const { gem, created } = playWord(m, spell(m, 'horse'));
    expect(created).toHaveLength(5);
    expect(gem).not.toBeNull();
    expect(created).toContain(gem);
    expect(gem!.owner).toBe(1);
    expect(m.last!.gem).toBe(gem!.kind);
  });

  it('breaks the other player’s gem when it is used as a plain letter', () => {
    const m = newMatch(5);
    const at = spell(m, 'goat');
    m.board[0][0] = tile('G', 'diamond', 1);
    const theirs = m.board[0][0];
    playWord(m, at);
    expect(m.board.flat()).not.toContain(theirs);
  });

  it('ends the match when a player runs out of health', () => {
    const m = newMatch(8);
    m.hp[1] = 1;
    playWord(m, spell(m, 'goat'));
    expect(m.hp[1]).toBe(0);
    expect(m.winner).toBe(0);
    expect(m.seat).toBe(0);
  });

  it('carries on the same after a save', () => {
    const a = newMatch(11);
    const b: Match = JSON.parse(JSON.stringify(a));
    playWord(a, spell(a, 'goat'));
    playWord(b, spell(b, 'goat'));
    expect(b).toEqual(a);
  });

  it('swaps every letter but the gems and passes the turn', () => {
    const m = newMatch(13);
    m.board[1][1] = tile('Z', 'gold', 0);
    const gem = m.board[1][1];
    const created = swapLetters(m);
    expect(created).toHaveLength(FRIENDS.cols * FRIENDS.rows - m.board.flat().filter((t) => t.kind !== 'normal').length);
    expect(m.board.flat()).toContain(gem);
    expect(m.seat).toBe(1);
  });

  it('picks a typed letter from a plain tile or your own gem before the other player’s gem', () => {
    const m = newMatch(21);
    for (const col of m.board) for (let r = 0; r < col.length; r++) col[r] = tile('X');
    m.board[0][0] = tile('E', 'gold', 1);
    m.board[1][0] = tile('E');
    m.board[2][0] = tile('E', 'green', 0);
    expect(tileForLetter(m.board, 'e', 0, [])).toEqual({ c: 2, r: 0 });
    expect(tileForLetter(m.board, 'e', 0, [{ c: 2, r: 0 }])).toEqual({ c: 1, r: 0 });
    expect(tileForLetter(m.board, 'e', 0, [{ c: 2, r: 0 }, { c: 1, r: 0 }])).toEqual({ c: 0, r: 0 });
    expect(tileForLetter(m.board, 'q', 0, [])).toBeNull();
  });
});
