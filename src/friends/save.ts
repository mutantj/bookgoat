// Friends keeps several matches at once, so you can play one while another waits: today a match against the bot or a
// hot-seat match on one phone, and later online matches waiting on a friend's turn. Each is saved under its own id.
// Also the bot's level, which grows as you beat it.
import { FRIENDS } from './tuning';
import type { Match } from './rules';

const LIST_KEY = 'bookgoat.friends.matches.v1';
const OLD_KEY = 'bookgoat.friends.hotseat.v1'; // the one match the first version kept
const BOT_KEY = 'bookgoat.friends.bot.v1';

/** Who the match is against. Online matches will be a third kind, with their code and seat. */
export type MatchKind = 'bot' | 'hotseat';

export interface SavedMatch {
  id: string;
  kind: MatchKind;
  createdAt: number;
  /** When a word was last played, for ordering the list. */
  updatedAt: number;
  match: Match;
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing or full storage: the matches just won't carry on later.
  }
}

const looksLikeMatch = (m: Match | null | undefined): m is Match =>
  !!m && Array.isArray(m.board) && m.board.length === FRIENDS.cols && m.board[0]?.length === FRIENDS.rows;

const newId = () => Math.random().toString(36).slice(2, 10);

/** Every saved match as stored, moving the first version's single match into the list the first time. */
function readAll(): SavedMatch[] {
  const list = (read<SavedMatch[]>(LIST_KEY) ?? []).filter((s) => s && looksLikeMatch(s.match));
  const old = read<Match>(OLD_KEY);
  if (old !== null) {
    if (looksLikeMatch(old)) {
      const now = Date.now();
      list.push({ id: newId(), kind: 'hotseat', createdAt: now, updatedAt: now, match: old });
    }
    write(LIST_KEY, list);
    write(OLD_KEY, null);
  }
  return list;
}

/** Whether the match is waiting on the person holding this phone, and a word or two saying where it stands. */
export function statusOf(s: SavedMatch): { label: string; yourMove: boolean } {
  const { match: m } = s;
  if (s.kind === 'bot') {
    if (m.winner !== undefined) return { label: m.winner === 0 ? 'You won' : `${FRIENDS.bot.name} won`, yourMove: false };
    return { label: 'Your turn', yourMove: true };
  }
  if (m.winner !== undefined) return { label: `Player ${m.winner + 1} won`, yourMove: false };
  return { label: `Player ${m.seat + 1} to pick`, yourMove: true };
}

/** All matches: the ones waiting on you first, then the most recently played. */
export function listMatches(): SavedMatch[] {
  return readAll().sort((a, b) => Number(statusOf(b).yourMove) - Number(statusOf(a).yourMove) || b.updatedAt - a.updatedAt);
}

export const getMatch = (id: string) => readAll().find((s) => s.id === id) ?? null;

/**
 * Save a new match. When the list is full the oldest finished match makes room; if every match is still being
 * played, nothing is saved and this returns null.
 */
export function createMatch(kind: MatchKind, match: Match): SavedMatch | null {
  const list = readAll();
  if (list.length >= FRIENDS.maxMatches) {
    const finished = list.filter((s) => s.match.winner !== undefined).sort((a, b) => a.updatedAt - b.updatedAt);
    if (!finished.length) return null;
    list.splice(list.indexOf(finished[0]), 1);
  }
  const now = Date.now();
  const saved: SavedMatch = { id: newId(), kind, createdAt: now, updatedAt: now, match };
  list.push(saved);
  write(LIST_KEY, list);
  return saved;
}

/** Save a match after a word or a swap. */
export function saveMatch(saved: SavedMatch) {
  saved.updatedAt = Date.now();
  const list = readAll();
  const i = list.findIndex((s) => s.id === saved.id);
  if (i >= 0) list[i] = saved;
  else list.push(saved);
  write(LIST_KEY, list);
}

export function removeMatch(id: string) {
  write(LIST_KEY, readAll().filter((s) => s.id !== id));
}

/** The level the next match against the bot starts at, from 1. */
export function botLevel(): number {
  const n = read<number>(BOT_KEY);
  return typeof n === 'number' && n >= 1 ? Math.min(Math.floor(n), FRIENDS.bot.levels) : 1;
}

/** After beating the bot in a match at `matchLevel`: the next match is a level harder, and an old easy win never lowers it. */
export function bumpBotLevel(matchLevel: number): number {
  const level = Math.min(FRIENDS.bot.levels, Math.max(botLevel(), matchLevel + 1));
  write(BOT_KEY, level);
  return level;
}
