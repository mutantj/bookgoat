// Friends' match rules, kept apart from the screen so they can be tested. Two players share one board,
// Adventure-style (pick any tiles; used tiles leave and the columns drop). A long word leaves a gem that belongs to
// whoever played it: only they get its bonus, and the other player can use it as a plain letter, which breaks it.
// The match is plain data (the random state included), so it can be saved and carried on.
import { TileFactory, type Pos, type Tile } from '../engine/board';
import { Rng } from '../engine/rng';
import { damageFor as wordDamage, gemTile, makeBoard, refill, type Board } from '../adventure/rules';
import { gemForLength } from '../adventure/tuning';
import type { GemKind } from '../engine/rules';
import { FRIENDS } from './tuning';

/** 0 is the player who goes first, 1 the other. */
export type Seat = 0 | 1;

export interface Match {
  /** The random state and the next tile id, so the board's refills carry on the same after a save. */
  rng: number;
  nextId: number;
  board: Board;
  hp: [number, number];
  /** Whose turn it is. */
  seat: Seat;
  /** Words played so far, by both players. */
  turn: number;
  /** The last word played, for the next player to see. */
  last?: { seat: Seat; word: string; damage: number; gem: GemKind | null };
  winner?: Seat;
}

export const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
const size = { cols: FRIENDS.cols, rows: FRIENDS.rows };

/** Run `fn` with the match's random and tile maker, then store where they got to. */
function withRandom<T>(m: Match, fn: (rng: Rng, factory: TileFactory) => T): T {
  const rng = new Rng(m.rng);
  const factory = new TileFactory(rng, m.nextId);
  const out = fn(rng, factory);
  m.rng = rng.state;
  m.nextId = factory.nextId;
  return out;
}

/** A new match from a seed: a fresh board, full health, the first player to go. The second player may start with a gem. */
export function newMatch(seed: number): Match {
  const m: Match = { rng: seed >>> 0, nextId: 1, board: [], hp: [FRIENDS.hp, FRIENDS.hp], seat: 0, turn: 0 };
  withRandom(m, (rng, factory) => {
    m.board = makeBoard((b) => factory.make(b), undefined, size);
    if (FRIENDS.secondPlayerGem) {
      const t = rng.pick(m.board.flat());
      t.kind = FRIENDS.secondPlayerGem;
      t.owner = 1;
    }
  });
  return m;
}

/** Is this tile a gem that `seat` gets the bonus from? */
export const ownGem = (t: Tile, seat: Seat) => t.kind !== 'normal' && t.owner === seat;

/** The damage `seat`'s word does: Adventure's formula with no enemy powers, counting only the player's own gems. */
export function damageFor(tiles: Tile[], seat: Seat) {
  return wordDamage(
    tiles.map((t) => (t.kind === 'normal' || ownGem(t, seat) ? t : { ...t, kind: 'normal' })),
    { powers: [] },
  );
}

/**
 * The player whose turn it is plays the word on `tiles`: it hurts the other player, the tiles leave and new ones drop
 * in, and a long word turns one of the new tiles into the player's gem. Then it's the other player's turn, unless
 * this won. Returns the damage, the new tiles and the gem tile, if any.
 */
export function playWord(m: Match, tiles: Pos[]): { damage: number; created: Tile[]; gem: (Tile & { kind: GemKind }) | null } {
  const seat = m.seat;
  const used = tiles.map((p) => m.board[p.c][p.r]);
  const word = used.map((t) => t.letter.toLowerCase()).join('');
  const damage = damageFor(used, seat).total;
  const foe = other(seat);
  m.hp[foe] = Math.max(0, m.hp[foe] - damage);
  const { created, gem } = withRandom(m, (rng, factory) => {
    const created = refill(m.board, tiles, (b) => factory.make(b));
    const kind = gemForLength(word.length);
    const tile = kind ? gemTile(created, () => false, (ts) => rng.pick(ts)) : null;
    if (!tile || !kind) return { created, gem: null };
    const gem = Object.assign(tile, { kind, owner: seat });
    return { created, gem };
  });
  m.last = { seat, word, damage, gem: gem ? gem.kind : null };
  m.turn++;
  if (m.hp[foe] <= 0) m.winner = seat;
  else m.seat = foe;
  return { damage, created, gem };
}

/** For a board with nothing to spell: every tile that isn't a gem gets a new letter, and the turn passes. Returns the new tiles. */
export function swapLetters(m: Match): Tile[] {
  const spots: Pos[] = [];
  m.board.forEach((col, c) => col.forEach((t, r) => t.kind === 'normal' && spots.push({ c, r })));
  const created = withRandom(m, (_, factory) => refill(m.board, spots, (b) => factory.make(b)));
  m.last = undefined;
  m.turn++;
  m.seat = other(m.seat);
  return created;
}

/** The tile to pick when `seat` types a letter: a plain tile, or their own gem first, and the other player's gems last. */
export function tileForLetter(board: Board, letter: string, seat: Seat, taken: Pos[]): Pos | null {
  const rank = (t: Tile) => (ownGem(t, seat) ? 0 : t.kind === 'normal' ? 1 : 2);
  const spots: Pos[] = [];
  board.forEach((col, c) =>
    col.forEach((t, r) => {
      if (t.letter.toLowerCase() === letter && !taken.some((p) => p.c === c && p.r === r)) spots.push({ c, r });
    }),
  );
  spots.sort((a, b) => rank(board[a.c][a.r]) - rank(board[b.c][b.r]));
  return spots[0] ?? null;
}
