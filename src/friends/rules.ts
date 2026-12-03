// Friends' match rules, kept apart from the screen so they can be tested. Two players share one board,
// Adventure-style (pick any tiles; used tiles leave and the columns drop). Each round both players spell a word from
// the same board without seeing the other's. The word worth more points wins, and the other player loses the
// difference in health; words worth the same do no damage. Then every tile either word used leaves, and each word of 5+
// letters leaves a gem that belongs to its player: only they get its bonus, and the other player can use it as a
// plain letter, which breaks it. The match is plain data (the random state included), so it can be saved and carried on.
import { TileFactory, type Pos, type Tile } from '../engine/board';
import { Rng } from '../engine/rng';
import { damageFor as wordPoints, gemTile, makeBoard, refill, type Board } from '../adventure/rules';
import { gemForLength } from '../adventure/tuning';
import type { GemKind } from '../engine/rules';
import { FRIENDS } from './tuning';

/** 0 is Player 1, who picks first each round; 1 is Player 2. */
export type Seat = 0 | 1;

/** How a round went. */
export interface RoundResult {
  words: [string, string];
  points: [number, number];
  /** Health lost by the player in `hurt`; 0 for a tie. */
  damage: number;
  hurt: Seat | null;
  /** The gem each player's word left, if it was long enough. */
  gems: [GemKind | null, GemKind | null];
}

export interface Match {
  /** The random state and the next tile id, so the board's refills carry on the same after a save. */
  rng: number;
  nextId: number;
  board: Board;
  hp: [number, number];
  /** Whose word is being picked: Player 1, then Player 2. */
  seat: Seat;
  /** Player 1's word this round, kept hidden while Player 2 picks. */
  pending?: Pos[];
  /** Rounds played so far. */
  round: number;
  /** The last round, for the players to see. */
  last?: RoundResult;
  winner?: Seat;
  /** In a match against the bot (src/friends/bot.ts), the level it started at. The bot plays seat 1. */
  bot?: { level: number };
}

export const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
const size = { cols: FRIENDS.cols, rows: FRIENDS.rows };
const same = (a: Pos, b: Pos) => a.c === b.c && a.r === b.r;

/** Run `fn` with the match's random and tile maker, then store where they got to. */
function withRandom<T>(m: Match, fn: (rng: Rng, factory: TileFactory) => T): T {
  const rng = new Rng(m.rng);
  const factory = new TileFactory(rng, m.nextId);
  const out = fn(rng, factory);
  m.rng = rng.state;
  m.nextId = factory.nextId;
  return out;
}

/** A new match from a seed: a fresh board, full health, Player 1 to pick. With `bot`, the bot plays Player 2. */
export function newMatch(seed: number, bot?: { level: number }): Match {
  const m: Match = { rng: seed >>> 0, nextId: 1, board: [], hp: [FRIENDS.hp, FRIENDS.hp], seat: 0, round: 0, ...(bot ? { bot } : {}) };
  withRandom(m, (_, factory) => (m.board = makeBoard((b) => factory.make(b), undefined, size)));
  return m;
}

/** Is this tile a gem that `seat` gets the bonus from? */
export const ownGem = (t: Tile, seat: Seat) => t.kind !== 'normal' && t.owner === seat;

/** The points `seat`'s word is worth: Adventure's damage formula with no enemy powers, counting only the player's own gems. */
export function damageFor(tiles: Tile[], seat: Seat) {
  return wordPoints(
    tiles.map((t) => (t.kind === 'normal' || ownGem(t, seat) ? t : { ...t, kind: 'normal' })),
    { powers: [] },
  );
}

const wordOn = (board: Board, tiles: Pos[]) => tiles.map((p) => board[p.c][p.r].letter.toLowerCase()).join('');

/**
 * The player whose turn it is locks in the word on `tiles`. Player 1's word is kept until Player 2 has picked theirs;
 * Player 2's settles the round. Returns the round, or null after Player 1.
 */
export function lockIn(m: Match, tiles: Pos[]): { result: RoundResult; created: Tile[] } | null {
  if (m.seat === 0 || !m.pending) {
    m.pending = tiles;
    m.seat = 1;
    return null;
  }
  return resolveRound(m, m.pending, tiles);
}

/**
 * Settle a round: compare the two words' points (before any new gems), hurt the lower one by the difference, take
 * every used tile off the board and drop new ones in, then give each long word's player a gem among the new tiles.
 */
export function resolveRound(m: Match, first: Pos[], second: Pos[]): { result: RoundResult; created: Tile[] } {
  const words: [string, string] = [wordOn(m.board, first), wordOn(m.board, second)];
  const points: [number, number] = [
    damageFor(first.map((p) => m.board[p.c][p.r]), 0).total,
    damageFor(second.map((p) => m.board[p.c][p.r]), 1).total,
  ];
  const gap = Math.abs(points[0] - points[1]);
  const hurt: Seat | null = gap === 0 ? null : points[0] < points[1] ? 0 : 1; // the same word can differ by its owner's gems
  const damage = hurt === null ? 0 : gap;
  if (hurt !== null) m.hp[hurt] = Math.max(0, m.hp[hurt] - damage);

  const used = [...first, ...second].filter((p, i, all) => all.findIndex((q) => same(p, q)) === i);
  const gems: [GemKind | null, GemKind | null] = [null, null];
  const created = withRandom(m, (rng, factory) => {
    const created = refill(m.board, used, (b) => factory.make(b));
    for (const seat of [0, 1] as Seat[]) {
      const kind = gemForLength(words[seat].length);
      if (!kind) continue;
      const tile = gemTile(created, (t) => t.kind !== 'normal', (ts) => rng.pick(ts)); // not the other word's new gem
      if (!tile) continue;
      Object.assign(tile, { kind, owner: seat });
      gems[seat] = kind;
    }
    return created;
  });

  m.last = { words, points, damage, hurt, gems };
  m.round++;
  m.seat = 0;
  delete m.pending;
  if (hurt !== null && m.hp[hurt] <= 0) m.winner = other(hurt);
  return { result: m.last, created };
}

/** For a board with nothing to spell: every tile that isn't a gem gets a new letter, and the round starts again. Returns the new tiles. */
export function swapLetters(m: Match): Tile[] {
  const spots: Pos[] = [];
  m.board.forEach((col, c) => col.forEach((t, r) => t.kind === 'normal' && spots.push({ c, r })));
  const created = withRandom(m, (_, factory) => refill(m.board, spots, (b) => factory.make(b)));
  m.seat = 0;
  delete m.pending;
  return created;
}

/** The tile to pick when `seat` types a letter: a plain tile, or their own gem first, and the other player's gems last. */
export function tileForLetter(board: Board, letter: string, seat: Seat, taken: Pos[]): Pos | null {
  const rank = (t: Tile) => (ownGem(t, seat) ? 0 : t.kind === 'normal' ? 1 : 2);
  const spots: Pos[] = [];
  board.forEach((col, c) =>
    col.forEach((t, r) => {
      if (t.letter.toLowerCase() === letter && !taken.some((p) => same(p, { c, r }))) spots.push({ c, r });
    }),
  );
  spots.sort((a, b) => rank(board[a.c][a.r]) - rank(board[b.c][b.r]));
  return spots[0] ?? null;
}
