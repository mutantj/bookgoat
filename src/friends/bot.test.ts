import { describe, expect, it } from 'vitest';
import botWordsText from '../data/botwords.txt?raw';
import type { Tile } from '../engine/board';
import { dict } from '../modes/mode';
import { botStep, botWord } from './bot';
import { newMatch, type Match } from './rules';
import { FRIENDS } from './tuning';

let nextId = 1000;
const tile = (letter: string, kind: Tile['kind'] = 'normal', owner?: number): Tile => ({ id: nextId++, letter, kind, owner });

/** A bot match whose board reads `rows` (top row first). */
function matchWith(rows: string[], seed = 1): Match {
  const m = newMatch(seed, { level: 1 });
  rows.forEach((row, r) => [...row].forEach((letter, c) => (m.board[c][r] = tile(letter === 'Q' ? 'Qu' : letter))));
  return m;
}

const spelled = (m: Match, tiles: { c: number; r: number }[]) => tiles.map((p) => m.board[p.c][p.r].letter.toLowerCase()).join('');
const everyday = new Set(botWordsText.split('# 20')[0].split(/\r?\n/).filter((w) => /^[a-z]+$/.test(w)));
const [weakest, strongest] = [FRIENDS.bot.steps[0], FRIENDS.bot.steps.at(-1)!];

describe('friends bot', () => {
  it('plays a real word, spelled by the tiles it picks, no longer than its step allows', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const m = newMatch(seed, { level: 1 });
      for (const step of FRIENDS.bot.steps) {
        const pick = botWord(m, step);
        if (!pick) continue;
        expect(spelled(m, pick.tiles)).toBe(pick.word);
        expect(dict.has(pick.word)).toBe(true);
        expect(new Set(pick.tiles.map((p) => `${p.c},${p.r}`)).size).toBe(pick.tiles.length);
        expect(pick.word.length).toBeLessThanOrEqual(step.maxLength);
      }
    }
  });

  it('only knows everyday words at first, and longer ones later', () => {
    const m = matchWith(['CATS', 'DOGE', 'RINP', 'LMUH']);
    const easy = botWord(m, weakest)!;
    expect(everyday.has(easy.word)).toBe(true);
    expect(easy.word.length).toBe(3);
    expect(botWord(m, strongest)!.word.length).toBeGreaterThan(4);
  });

  it('spells qu with the Qu tile', () => {
    const m = matchWith(['QIEX', 'TZZZ', 'ZZZZ', 'ZZZZ']);
    const pick = botWord(m, strongest)!;
    expect(pick.word).toMatch(/qu/);
    expect(pick.tiles).toContainEqual({ c: 0, r: 0 });
    expect(spelled(m, pick.tiles)).toBe(pick.word);
  });

  it('uses its own gem rather than a plain tile, and leaves yours alone', () => {
    const m = matchWith(['CATZ', 'ZZZZ', 'ZZZZ', 'ZZZZ']);
    m.board[0][1] = tile('C', 'gold', 1); // the bot's
    m.board[1][1] = tile('A', 'gold', 0); // yours
    const pick = botWord(m, weakest)!;
    expect(pick.word).toBe('cat');
    expect(pick.tiles).toContainEqual({ c: 0, r: 1 });
    expect(pick.tiles).not.toContainEqual({ c: 1, r: 1 });
  });

  it('picks the same word from the same match', () => {
    const m = newMatch(7, { level: 1 });
    expect(botWord(m, FRIENDS.bot.steps[2])).toEqual(botWord(structuredClone(m), FRIENDS.bot.steps[2]));
  });

  it('finds nothing on a board with no words', () => {
    expect(botWord(matchWith(['ZZZZ', 'ZZZZ', 'XXXX', 'QQQQ']), strongest)).toBeNull();
  });

  it('gets a step stronger every few rounds, starting from its level, up to its best', () => {
    const per = FRIENDS.bot.roundsPerStep;
    expect(botStep(1, 0)).toBe(weakest);
    expect(botStep(1, per - 1)).toBe(weakest);
    expect(botStep(1, per)).toBe(FRIENDS.bot.steps[1]);
    expect(botStep(3, 0)).toBe(FRIENDS.bot.steps[2]);
    expect(botStep(FRIENDS.bot.levels, 1000)).toBe(strongest);
  });
});
