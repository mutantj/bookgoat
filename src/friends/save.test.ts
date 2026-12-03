import { beforeEach, describe, expect, it } from 'vitest';
import { newMatch } from './rules';
import { botLevel, bumpBotLevel, createMatch, getMatch, listMatches, removeMatch, saveMatch, statusOf } from './save';
import { FRIENDS } from './tuning';

// A stand-in for the browser's localStorage.
const store = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage;

const finished = (seed: number) => Object.assign(newMatch(seed), { winner: 0 as const });

describe('saved friends matches', () => {
  beforeEach(() => store.clear());

  it('moves the first version’s single match into the list, once', () => {
    const old = newMatch(5);
    store.set('bookgoat.friends.hotseat.v1', JSON.stringify(old));
    const list = listMatches();
    expect(list).toHaveLength(1);
    expect(list[0].kind).toBe('hotseat');
    expect(list[0].match.board).toEqual(old.board);
    expect(store.has('bookgoat.friends.hotseat.v1')).toBe(false);
    expect(listMatches()).toHaveLength(1);
  });

  it('keeps each match under its own id', () => {
    const a = createMatch('bot', newMatch(1, { level: 2 }))!;
    const b = createMatch('hotseat', newMatch(2))!;
    a.match.hp[1] = 3;
    saveMatch(a);
    expect(getMatch(a.id)!.match.hp[1]).toBe(3);
    expect(getMatch(b.id)!.match.hp[1]).toBe(FRIENDS.hp);
    removeMatch(a.id);
    expect(getMatch(a.id)).toBeNull();
    expect(listMatches().map((s) => s.id)).toEqual([b.id]);
  });

  it('lists the matches waiting on you first, then the latest played', () => {
    const done = createMatch('bot', finished(1))!;
    const older = createMatch('hotseat', newMatch(2))!;
    const newer = createMatch('bot', newMatch(3, { level: 1 }))!;
    Object.assign(done, { updatedAt: 300 });
    Object.assign(older, { updatedAt: 100 });
    Object.assign(newer, { updatedAt: 200 });
    store.set('bookgoat.friends.matches.v1', JSON.stringify([done, older, newer]));
    expect(listMatches().map((s) => s.id)).toEqual([newer.id, older.id, done.id]);
  });

  it('makes room by dropping the oldest finished match, and refuses when every match is still going', () => {
    const first = createMatch('bot', finished(1))!;
    for (let i = 1; i < FRIENDS.maxMatches; i++) createMatch('hotseat', newMatch(i + 1));
    expect(createMatch('hotseat', newMatch(99))).not.toBeNull();
    expect(getMatch(first.id)).toBeNull();
    expect(listMatches()).toHaveLength(FRIENDS.maxMatches);
    expect(createMatch('hotseat', newMatch(100))).toBeNull();
  });

  it('says where each match stands', () => {
    const base = { id: 'x', createdAt: 0, updatedAt: 0 };
    expect(statusOf({ ...base, kind: 'bot', match: newMatch(1, { level: 1 }) })).toEqual({ label: 'Your turn', yourMove: true });
    expect(statusOf({ ...base, kind: 'bot', match: finished(1) })).toEqual({ label: 'You won', yourMove: false });
    const p2 = Object.assign(newMatch(1), { seat: 1 as const });
    expect(statusOf({ ...base, kind: 'hotseat', match: p2 })).toEqual({ label: 'Player 2 to pick', yourMove: true });
    expect(statusOf({ ...base, kind: 'hotseat', match: finished(1) })).toEqual({ label: 'Player 1 won', yourMove: false });
  });

  it('raises the bot’s level when you beat it, never lowers it, and stops at the top', () => {
    expect(botLevel()).toBe(1);
    expect(bumpBotLevel(1)).toBe(2);
    expect(bumpBotLevel(1)).toBe(2); // an old, easier match doesn't lower it
    expect(bumpBotLevel(FRIENDS.bot.levels)).toBe(FRIENDS.bot.levels);
    expect(botLevel()).toBe(FRIENDS.bot.levels);
  });
});
