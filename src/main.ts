import './style.css';
import type { Game, TurnResult } from './engine/game';
import { isAdjacent, samePos, type Pos, type Tile } from './engine/board';
import { GEM_KINDS, RULES, type GemKind } from './engine/rules';
import { Goat } from './ui/goat';
import { goatName } from './ui/look';
import { addScore, loadGame, loadInitials, loadScores, saveInitials } from './ui/storage';
import { TOP, fetchTop, flushPending, leaderboardEnabled, pendingCount, postScore, qualifies, type OnlineScore } from './ui/leaderboard';
import type { EndReason, GameMode, ModeHost, ModeId } from './modes/mode';
import { createClassic } from './modes/classic';
import { createBlitz } from './modes/blitz';
import welcomeUrl from '../audio/export/welcometobookgoat.wav';
import welcomeJaw from '../audio/export/welcometobookgoat.jaw.json';
import goodUrl from '../audio/export/good.wav';
import goodJaw from '../audio/export/good.jaw.json';
import prettyGoodUrl from '../audio/export/prettygood.wav';
import prettyGoodJaw from '../audio/export/prettygood.jaw.json';
import niceUrl from '../audio/export/nice.wav';
import niceJaw from '../audio/export/nice.jaw.json';
import excellentUrl from '../audio/export/excellent.wav';
import excellentJaw from '../audio/export/excellent.jaw.json';
import boardResetUrl from '../audio/export/boardreset.wav';
import tileSelectUrl from '../audio/export/tileselect.wav';
import wordPowerUrl from '../audio/export/word_power.wav';
import gemSpawnUrl from '../audio/export/gemspawn.wav';
import { loadEffect } from './ui/sound';
import { isSpeaking, lipSync, speak } from './ui/voice';
import type { JawTrack } from './ui/jaw';
import leaderboardIcon from '../art/leaderboard.svg?raw';
import gearIcon from '../art/gear.svg?raw';
import { FEATURES } from './features';

declare const __APP_VERSION__: string; // from package.json, see vite.config.ts

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const host: ModeHost = {
  get game() {
    return game;
  },
  say: (html) => say(html),
  clearSelection: () => clearSelection(),
  showGameOver: (reason) => showGameOver(reason),
};
const classic = createClassic(host);
const blitz = createBlitz(host);
const modes = [classic, blitz];

let mode: GameMode = classic;
let game = classic.enter();
let selection: Pos[] = [];
let busy = false; // during tile animations

const boardEl = $('board');
const chainEl = $('chain') as unknown as SVGSVGElement;
const goat = new Goat($('goat'));
const tileEls = new Map<number, HTMLDivElement>();

/** True while the board shouldn't take input: animating, game over, or held by the mode (Blitz's countdown). */
const locked = () => busy || game.state.gameOver || !mode.canPlay();

/* ---------------- Geometry ---------------- */

let cell = 48;

// In a mobile browser the address bar slides in and out as the page moves, changing innerHeight and
// firing resize. Size against the small viewport height (100svh: the height with the bars showing),
// which holds still, so the board doesn't keep growing and shrinking.
const heightProbe = document.createElement('div');
heightProbe.style.cssText = 'position:fixed;top:0;left:0;width:0;visibility:hidden;pointer-events:none;height:100vh;height:100svh';
document.body.appendChild(heightProbe);
const stableHeight = () => heightProbe.offsetHeight || window.innerHeight;

let fitted = { w: 0, h: 0 };
function fitBoard() {
  fitted = { w: window.innerWidth, h: stableHeight() };
  const wide = window.innerWidth >= 900;
  const availW = wide ? 560 : boardEl.parentElement!.clientWidth;
  // On phones keep the whole game on one screen: subtract the HUD (two rows), goat and controls.
  const reserved = wide ? 230 : 360;
  const availH = Math.max(fitted.h - reserved, 300);
  cell = Math.floor(Math.max(36, Math.min(availW / RULES.cols, availH / (RULES.rows + 0.5), 78)));
  document.documentElement.style.setProperty('--s', `${cell}px`);
  render(true);
}

const tileXY = (p: Pos) => ({ x: p.c * cell, y: p.r * cell + (p.c % 2 ? cell / 2 : 0) });

function posAt(clientX: number, clientY: number, strict: boolean): Pos | null {
  const rect = boardEl.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const c = Math.floor(x / cell);
  if (c < 0 || c >= RULES.cols) return null;
  const yy = y - (c % 2 ? cell / 2 : 0);
  const r = Math.floor(yy / cell);
  if (r < 0 || r >= RULES.rows) return null;
  if (strict) {
    // While dragging, only count the inner part of a tile so diagonal moves don't clip corners.
    const dx = x - (c + 0.5) * cell;
    const dy = yy - (r + 0.5) * cell;
    if (Math.hypot(dx, dy) > cell * 0.42) return null;
  }
  return { c, r };
}

/* ---------------- Rendering ---------------- */

function makeTileEl(t: Tile): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'tile';
  el.dataset.id = String(t.id);
  el.setAttribute('role', 'gridcell');
  el.innerHTML = `<div class="tile-face"><span class="tile-letter"></span><span class="tile-value"></span></div>`;
  boardEl.appendChild(el);
  tileEls.set(t.id, el);
  return el;
}

function paintTile(el: HTMLDivElement, t: Tile) {
  const letter = el.querySelector('.tile-letter')!;
  if (letter.textContent !== t.letter) letter.textContent = t.letter;
  letter.classList.toggle('qu', t.letter === 'Qu');
  const v = RULES.letterValues[t.letter] ?? 1;
  el.querySelector('.tile-value')!.textContent = v > 1 ? String(v) : '';
  el.dataset.kind = t.kind;
  el.classList.toggle('gem', t.kind !== 'normal' && t.kind !== 'burning');
  el.setAttribute('aria-label', `${t.letter}${t.kind !== 'normal' ? ` (${t.kind})` : ''}`);
}

/** Place every tile. New tiles start above their column so they fall in. */
function render(instant = false, newIds: number[] = []) {
  const fresh = new Set(newIds);
  const seen = new Set<number>();
  game.board.forEach((col, c) => {
    const incoming = col.filter((t) => fresh.has(t.id) || !tileEls.has(t.id)).length;
    col.forEach((t, r) => {
      seen.add(t.id);
      let el = tileEls.get(t.id);
      const { x, y } = tileXY({ c, r });
      if (!el) {
        el = makeTileEl(t);
        if (!instant) {
          el.classList.add('no-anim');
          el.style.transform = `translate(${x}px, ${y - incoming * cell - cell}px)`;
          void el.offsetWidth;
          el.classList.remove('no-anim');
        }
      }
      if (instant) el.classList.add('no-anim');
      paintTile(el, t);
      el.style.transform = `translate(${x}px, ${y}px)`;
      if (instant) {
        void el.offsetWidth;
        el.classList.remove('no-anim');
      }
    });
  });
  for (const [id, el] of tileEls) if (!seen.has(id) && !el.classList.contains('leaving')) (el.remove(), tileEls.delete(id));
  renderSelection();
  renderHud();
}

const playWordPower = loadEffect(wordPowerUrl);
const WORD_PITCH = { semitonesPerLetter: 1, maxSemitones: 9 }; // each letter past 3 raises it a semitone, up to 12 letters
let soundedWord = ''; // the valid word last announced, so redraws don't replay the sound

/** A praise line Rapunzel says out loud, with its jaw track. */
function voiceLine(url: string, jaw: JawTrack) {
  const audio = new Audio(url);
  audio.preload = 'auto';
  return { audio, jaw };
}
/** Long words get praise, picked from the first entry the word is long enough for (at random when there are two). */
const PRAISE = [
  { min: 8, lines: [voiceLine(excellentUrl, excellentJaw)] },
  { min: 7, lines: [voiceLine(niceUrl, niceJaw)] },
  { min: 6, lines: [voiceLine(goodUrl, goodJaw), voiceLine(prettyGoodUrl, prettyGoodJaw)] },
];

/** The goat on screen who says the praise: Classic's, Adventure's, or in Friends the one whose turn it is. */
function speakingGoat(): HTMLElement {
  if (!$('adventure').hidden) return $('adv-goat');
  if (!$('friends').hidden) return document.querySelector<HTMLElement>('#friends .fr-active .goat') ?? $('fr-goat-0');
  return $('goat');
}

/**
 * When the selection turns into a valid word (a different one from last time), play the word-power sound, higher for
 * longer words, and have Rapunzel praise a long one. A line still playing is never cut off: the new one is skipped.
 */
function soundWord(valid: string) {
  if (valid && valid !== soundedWord) {
    playWordPower(Math.min((valid.length - 3) * WORD_PITCH.semitonesPerLetter, WORD_PITCH.maxSemitones));
    const praise = PRAISE.find((p) => valid.length >= p.min);
    if (praise && !isSpeaking()) {
      const line = pick(praise.lines);
      speak(speakingGoat(), line.audio, line.jaw);
    }
  }
  soundedWord = valid;
}

const playGemSpawnSound = loadEffect(gemSpawnUrl);
/** A new gem tile appeared: green plays the sound as recorded, and each better gem a semitone higher. */
function playGemSpawn(kind: GemKind) {
  playGemSpawnSound(GEM_KINDS.indexOf(kind));
}

function renderSelection() {
  const ids = new Set(selection.map((p) => game.board[p.c][p.r].id));
  const lastId = selection.length ? game.board[selection.at(-1)!.c][selection.at(-1)!.r].id : -1;
  for (const [id, el] of tileEls) {
    el.classList.toggle('selected', ids.has(id));
    el.classList.toggle('last', id === lastId);
  }
  // Chain line through the selected tiles
  const pts = selection.map((p) => {
    const { x, y } = tileXY(p);
    return `${(x + cell / 2).toFixed(1)} ${(y + cell / 2).toFixed(1)}`;
  });
  chainEl.innerHTML = pts.length > 1 ? `<path d="M${pts.join(' L')}"/>` : '';

  const wordEl = $('current-word');
  const ptsEl = $('current-points');
  const feed = $<HTMLButtonElement>('btn-feed');
  wordEl.className = 'current-word';
  if (!selection.length) {
    soundWord('');
    wordEl.innerHTML = '&nbsp;';
    ptsEl.textContent = '';
    feed.disabled = true;
    feed.textContent = `Feed ${goatName()}`;
    return;
  }
  const pv = game.preview(selection);
  soundWord(pv.valid ? pv.word : '');
  wordEl.textContent = pv.word;
  wordEl.classList.add(pv.valid ? 'valid' : 'invalid');
  ptsEl.textContent = pv.valid ? `${pv.points} pts` : pv.length < RULES.minWordLength ? '' : 'not a word';
  feed.disabled = !pv.valid || busy;
  feed.textContent = pv.valid ? `Feed · ${pv.points}` : `Feed ${goatName()}`;
}

function renderHud() {
  const s = game.state;
  $('score').textContent = s.score.toLocaleString();
  $('level').textContent = String(s.level);
  const target = game.levelTarget;
  $('level-progress-text').textContent = `${s.levelPoints.toLocaleString()} / ${target.toLocaleString()}`;
  const pct = Math.min(100, (s.levelPoints / target) * 100);
  $('hay-fill').style.width = `${pct}%`;
  $('hay').setAttribute('aria-valuenow', String(Math.round(pct)));
  const bw = $('bonus-word');
  bw.textContent = s.bonusWord;
  bw.classList.toggle('found', s.bonusFound);
  const danger = game.danger();
  boardEl.style.setProperty('--heat', String(Math.max(0, danger - 0.3) * 1.2));
  goat.setWorried(danger >= 0.75 && !s.gameOver);
  goat.setSad(s.gameOver);
}

/* ---------------- Speech ---------------- */

// A function declaration so modes can speak while the first game is being set up.
function say(html: string) {
  $('bubble').innerHTML = html;
}
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

function sayForTurn(res: TurnResult) {
  const w = `<b>${res.word.toUpperCase()}</b>`;
  if (res.gameOver) return say('The fire reached the bottom. My library is toast!');
  if (res.bonusHit) return say(`${w}! That's the bonus word. Delicious.`);
  if (res.blastedTileIds.length) return say(`BOOM! The gem in ${w} blew up ${res.blastedTileIds.length} tiles for +${res.blastPoints}.`);
  if (res.gemEarned) return say(`${w} was so long it left a ${res.gemEarned} gem behind.`);
  if (res.spawnedBurning.length) return say(`${w}… short words make sparks. Watch that fire!`);
  if (game.danger() >= 0.75) return say(`Use the burning tile before it hits the bottom!`);
  if (res.word.length >= 5) return say(pick([`Mmm, ${w}. Chewy.`, `${w}! Now that's a meal.`, `${w} — five stars.`]));
  return say(pick([`${w}. A little snack.`, `Crunch. ${w}.`, `${w}, nom.`, `More please!`]));
}

/* ---------------- Turns ---------------- */

function animateOut(ids: number[], cls: 'eaten' | 'burnt' | 'blasted') {
  for (const id of ids) {
    const el = tileEls.get(id);
    if (!el) continue;
    tileEls.delete(id);
    el.classList.add('leaving', cls);
    el.classList.remove('selected', 'last');
    window.setTimeout(() => el.remove(), 650);
  }
}

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const FEED = { lift: 100, gap: 50, maxStagger: 300, flight: 420 }; // ms
let feedGen = 0;

/** Middle of Rapunzel's mouth (or jaw) on screen, read from the SVG so it follows the artwork. */
function mouthPoint() {
  const svg = $('goat').querySelector('svg')!;
  const box = svg.getBoundingClientRect();
  const part = svg.querySelector<SVGGraphicsElement>('.mouth, .jaw');
  if (!part) return { x: box.left + box.width / 2, y: box.top + box.height * 0.7 };
  const bb = part.getBBox();
  const vb = svg.viewBox.baseVal;
  return {
    x: box.left + ((bb.x + bb.width / 2 - vb.x) * box.width) / vb.width,
    y: box.top + ((bb.y + bb.height / 2 - vb.y) * box.height) / vb.height,
  };
}

function crumbs(at: { x: number; y: number }) {
  for (let i = 0; i < 3; i++) {
    const c = document.createElement('div');
    c.className = 'crumb';
    c.style.left = `${at.x}px`;
    c.style.top = `${at.y}px`;
    $('fly-layer').appendChild(c);
    const angle = Math.PI * (0.1 + 0.8 * Math.random()); // fan out downward
    const dist = 12 + Math.random() * 14;
    c.animate(
      [
        { transform: 'translate(-50%, -50%)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist}px)) rotate(${Math.random() * 360}deg)`, opacity: 0 },
      ],
      { duration: 380, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' },
    ).onfinish = () => c.remove();
  }
}

/** Lift the eaten tiles off the board and fly them one by one into Rapunzel's mouth, then call done. */
function feedTiles(ids: number[], done: () => void) {
  if (reduceMotion.matches) {
    animateOut(ids, 'eaten');
    return done();
  }
  const els = ids.map((id) => tileEls.get(id)).filter((el): el is HTMLDivElement => !!el);
  for (const id of ids) tileEls.delete(id);
  if (!els.length) return done();

  const gen = ++feedGen;
  const target = mouthPoint();
  const gap = els.length > 1 ? Math.min(FEED.gap, FEED.maxStagger / (els.length - 1)) : 0;
  let left = els.length;
  window.setTimeout(() => gen === feedGen && goat.openMouth(true), FEED.lift + FEED.flight - 150);

  els.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    const fly = el.cloneNode(true) as HTMLDivElement;
    el.remove();
    fly.classList.remove('last');
    fly.classList.add('flying');
    fly.style.transform = '';
    fly.style.left = `${r.left}px`;
    fly.style.top = `${r.top}px`;
    $('fly-layer').appendChild(fly);

    // Quadratic curve from the tile to the mouth, bowing up and out so the tiles arc rather than slide.
    const lift = -cell * 0.15;
    const dx = target.x - (r.left + r.width / 2);
    const dy = target.y - (r.top + r.height / 2);
    const side = i % 2 ? 1 : -1;
    const ctrl = { x: dx / 2 + side * cell * 0.8, y: Math.min(lift, dy) - cell * 1.2 };
    const spin = side * (100 + i * 25);
    const start = FEED.lift + i * gap;
    const total = start + FEED.flight;
    const at = (x: number, y: number, s: number, rot = 0) => `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${s})`;
    const frames: Keyframe[] = [
      { offset: 0, transform: at(0, 0, 1) },
      { offset: FEED.lift / total, transform: at(0, lift, 1.12) },
      { offset: start / total, transform: at(0, lift, 1.12) },
    ];
    for (let k = 1; k <= 8; k++) {
      const t = (k / 8) ** 1.4; // speed up toward the mouth
      const x = 2 * (1 - t) * t * ctrl.x + t * t * dx;
      const y = (1 - t) ** 2 * lift + 2 * (1 - t) * t * ctrl.y + t * t * dy;
      frames.push({ offset: (start + (FEED.flight * k) / 8) / total, transform: at(x, y, 1.12 - 0.9 * t ** 0.7, spin * t) });
    }
    fly.animate(frames, { duration: total, fill: 'forwards' }).onfinish = () => {
      fly.remove();
      crumbs(target);
      if (gen === feedGen) goat.bite();
      if (--left) return;
      if (gen === feedGen) goat.openMouth(false);
      done();
    };
  });
}

function submit() {
  if (locked() || !selection.length) return;
  const eatenIds = selection.map((p) => game.board[p.c][p.r].id);
  const res = game.submit(selection);
  if (!res.ok) {
    boardEl.classList.remove('shake');
    void boardEl.offsetWidth;
    boardEl.classList.add('shake');
    if (res.reason === 'not-a-word') say(`Hmm, <b>${res.word.toUpperCase()}</b> isn't in my book.`);
    if (res.reason === 'too-short') say('Words need at least three letters.');
    return;
  }
  selection = [];
  busy = true;
  feedTiles(eatenIds, () => {
    goat.react(res.levelUp || res.bonusHit || res.gemEarned ? 'cheer' : 'chew');
    sayForTurn(res);
  });
  animateOut(res.burnedTileIds, 'burnt');
  animateOut(res.blastedTileIds, 'blasted');
  if (res.gemEarned) playGemSpawn(res.gemEarned);
  if (res.blastedTileIds.length) {
    boardEl.classList.remove('boom');
    void boardEl.offsetWidth;
    boardEl.classList.add('boom');
  }
  render(false, res.newTileIds);
  mode.save(game);
  const extra = mode.afterTurn(res);
  if (res.levelUp) toast(`Level ${game.state.level}!${extra} New bonus word: ${game.state.bonusWord.toUpperCase()}`);
  else if (res.bonusHit) toast(`Bonus word! +${res.bonusPoints}`);
  window.setTimeout(() => {
    busy = false;
    renderSelection();
    if (res.gameOver) showGameOver('fire');
  }, 380);
}

/** Played whenever a fresh board appears, and on Scramble. */
const boardReset = new Audio(boardResetUrl);
boardReset.preload = 'auto'; // ready before the first board drops
function playBoardReset() {
  boardReset.currentTime = 0;
  boardReset.play().catch(() => {}); // sound is a nice-to-have; never block the game on it
}

function scramble() {
  if (locked()) return;
  const res = game.scramble();
  playBoardReset();
  selection = [];
  animateOut(res.burnedTileIds, 'burnt');
  for (const el of tileEls.values()) {
    el.animate?.([{ transform: el.style.transform + ' rotateY(0deg)' }, { transform: el.style.transform + ' rotateY(180deg)' }, { transform: el.style.transform + ' rotateY(360deg)' }], { duration: 350 });
  }
  say('Shuffled! But scrambling started a fire somewhere up top.');
  render();
  mode.save(game);
  if (res.gameOver) window.setTimeout(() => showGameOver('fire'), 400);
}

function confirmScramble() {
  if (locked()) return;
  showOverlay('Scramble the board?', '<p>Every letter gets shuffled, and a fire starts somewhere up top.</p>', [
    { label: 'Cancel', run: hideOverlay },
    {
      label: 'Scramble',
      primary: true,
      run: () => {
        hideOverlay();
        scramble();
      },
    },
  ]);
}

function clearSelection() {
  selection = [];
  renderSelection();
}

/** Swap in a different game. Its tiles drop in with the board-reset sound, now or later with dropTiles(). */
function loadBoard(g: Game, drop = true) {
  for (const el of tileEls.values()) el.remove();
  tileEls.clear();
  game = g;
  selection = [];
  hideOverlay();
  if (drop) dropTiles();
  else renderHud();
}

function dropTiles() {
  playBoardReset(); // started first so the sound lands with the tiles
  render();
}

/** Switch to a mode from the home screen. The board changes now; the mode begins once the home screen has gone. */
function enterMode(m: GameMode) {
  mode.stop();
  mode = m;
  $('app').dataset.mode = m.id;
  $('mode-chip').textContent = m.name;
  loadBoard(m.enter(), false); // the tiles drop in once the home screen has gone
}

function newGame() {
  mode.stop();
  loadBoard(mode.restart());
  mode.save(game);
  mode.begin();
}

/* ---------------- Input: taps & drags ---------------- */

let downPos: Pos | null = null;
let dragging = false;
let pointerId: number | null = null;

const playTileSelect = loadEffect(tileSelectUrl);

function tap(p: Pos) {
  const idx = selection.findIndex((q) => samePos(q, p));
  const last = selection.at(-1);
  if (samePos(last ?? { c: -1, r: -1 }, p)) {
    if (game.preview(selection).valid) return submit();
    selection.pop();
  } else if (idx >= 0) selection = selection.slice(0, idx + 1);
  else {
    selection = last && isAdjacent(last, p) ? [...selection, p] : [p];
    playTileSelect();
  }
  renderSelection();
}

function dragInto(p: Pos) {
  const last = selection.at(-1)!;
  if (samePos(last, p)) return;
  const prev = selection.at(-2);
  if (prev && samePos(prev, p)) selection.pop(); // backtrack
  else if (!selection.some((q) => samePos(q, p)) && isAdjacent(last, p)) {
    selection.push(p);
    playTileSelect();
  }
  renderSelection();
}

boardEl.addEventListener('pointerdown', (e) => {
  if (locked()) return;
  const p = posAt(e.clientX, e.clientY, false);
  if (!p) return;
  downPos = p;
  dragging = false;
  pointerId = e.pointerId;
  boardEl.setPointerCapture(e.pointerId);
});
boardEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pointerId || !downPos) return;
  const p = posAt(e.clientX, e.clientY, true);
  if (!p || samePos(p, downPos) && !dragging) return;
  if (!dragging) {
    dragging = true;
    const last = selection.at(-1);
    if (!last || !samePos(last, downPos)) {
      selection = [downPos];
      playTileSelect();
    }
  }
  dragInto(p);
});
const endPointer = (e: PointerEvent) => {
  if (e.pointerId !== pointerId) return;
  if (downPos && !dragging) tap(downPos);
  downPos = null;
  dragging = false;
  pointerId = null;
};
boardEl.addEventListener('pointerup', endPointer);
boardEl.addEventListener('pointercancel', (e) => {
  downPos = null;
  dragging = false;
  if (e.pointerId === pointerId) pointerId = null;
});

/* ---------------- Input: keyboard shortcuts (no typing words) ---------------- */

window.addEventListener('keydown', (e) => {
  if (!$('overlay').hidden) {
    if (e.key === 'Escape') hideOverlay();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey || locked() || !$('splash').hidden || !$('adventure').hidden || !$('friends').hidden) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    submit();
  } else if (e.key === 'Escape') clearSelection();
  else if (e.key === 'Backspace') {
    e.preventDefault();
    selection.pop();
    renderSelection();
  }
});

/* ---------------- Overlays ---------------- */

let overlayGen = 0; // bumps whenever the overlay changes, so late network replies don't touch a newer one

function showOverlay(title: string, body: string, actions: { label: string; primary?: boolean; run: () => void }[], column = false) {
  overlayGen++;
  $('overlay-title').textContent = title;
  $('overlay-body').innerHTML = body;
  const box = $('overlay-actions');
  box.innerHTML = '';
  box.classList.toggle('menu-actions', column); // the menu: one full-width button per row
  for (const a of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${a.primary ? 'btn-feed' : 'btn-quiet'}`;
    b.textContent = a.label;
    b.addEventListener('click', a.run);
    box.appendChild(b);
  }
  $('overlay').hidden = false;
  (box.querySelector('.btn-feed') as HTMLElement | null)?.focus();
}
function hideOverlay() {
  overlayGen++;
  $('overlay').hidden = true;
  mode.resume?.(); // back to the game from the menu: Blitz's clock carries on
}

function scoresHtml(m: GameMode, highlight = -1) {
  const scores = loadScores(m.id);
  if (!scores.length) return '';
  return `<p class="label" style="color:#5b6b68">Best ${m.scoresLabel} on this device</p><ol class="scores">${scores
    .map((s, i) => `<li${i === highlight ? ' style="font-weight:700"' : ''}>${s.score.toLocaleString()} · level ${s.level}${s.best ? ` · ${s.best.toUpperCase()}` : ''}</li>`)
    .join('')}</ol>`;
}

function showGameOver(reason: EndReason) {
  const s = game.state;
  mode.stop();
  const rank = addScore(mode.id, { score: s.score, level: s.level, best: s.bestWord?.word ?? '', date: new Date().toISOString() });
  mode.save(null);
  const title = rank === 0 ? mode.bestTitle : reason === 'time' ? "Time's up!" : 'The library burned down';
  showOverlay(
    title,
    `<div class="final-score">${s.score.toLocaleString()}</div>
     <p>${mode.summary(game, reason)}${
       s.bestWord ? ` Best word: <b>${s.bestWord.word.toUpperCase()}</b> for ${s.bestWord.points}.` : ''
     }</p><div id="online-entry">${leaderboardEnabled ? '<p class="lb-note">Loading the leaderboard…</p>' : scoresHtml(mode, rank)}</div>`,
    [
      { label: 'Home', run: showHome },
      { label: 'Play again', primary: true, run: newGame },
    ],
  );
  if (leaderboardEnabled) void showOnlineResult(mode, { score: s.score, level: s.level, bestWord: s.bestWord?.word ?? '' }, rank);
}

/* ---------------- Online leaderboard ---------------- */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const scoreLine = (s: { score: number; level: number; bestWord: string }) =>
  `${s.score.toLocaleString()} · level ${s.level}${s.bestWord ? ` · ${esc(s.bestWord.toUpperCase())}` : ''}`;

const initialsInput = () =>
  `<input id="initials" maxlength="3" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="AAA" aria-label="Your initials" value="${esc(loadInitials())}" />`;

/** The top 10, with `highlight` in bold. With `entry`, the player's new score is slotted in at `entry.at` with a box for initials. */
function onlineHtml(top: OnlineScore[], highlight = -1, entry?: { at: number; score: GameResult }) {
  const rows = top.map((s, i) => `<li${i === highlight ? ' class="mine"' : ''}><b>${esc(s.initials)}</b> · ${scoreLine(s)}</li>`);
  if (entry) {
    rows.splice(
      entry.at,
      0,
      `<li class="mine entry"><form id="entry-form" class="entry-form">${initialsInput()}<span>${scoreLine(entry.score)}</span></form></li>`,
    );
  }
  if (!rows.length) return '<p>No scores yet. Be the first!</p>';
  return `<ol class="scores">${rows.slice(0, TOP).join('')}</ol>`;
}

function waitingHtml(board: ModeId) {
  const n = pendingCount(board);
  return n ? `<p class="lb-note">${n} of your scores ${n === 1 ? 'is' : 'are'} waiting to post.</p>` : '';
}

async function showLeaderboard(m: GameMode, back = hideOverlay) {
  showOverlay(`${m.name} leaderboard`, '<p class="lb-note">Loading…</p>', [{ label: back === hideOverlay ? 'Close' : 'Back', primary: true, run: back }]);
  const gen = overlayGen;
  await flushPending();
  const top = await fetchTop(m.id);
  if (gen !== overlayGen) return;
  $('overlay-body').innerHTML = top
    ? onlineHtml(top) + waitingHtml(m.id)
    : `<p>You're offline. The leaderboard needs a connection.</p>${waitingHtml(m.id)}`;
}

type GameResult = { score: number; level: number; bestWord: string };

const boardLabel = (m: GameMode) => `<p class="label" style="color:#5b6b68">${m.name} leaderboard</p>`;

/**
 * Game over with the leaderboard on: show the online top 10 straight away. A score that makes it is slotted in
 * at its place, highlighted, with a box for initials and a Post button. Offline, it falls back to an initials
 * box (the score posts later) and this device's best scores.
 */
async function showOnlineResult(m: GameMode, result: GameResult, localRank: number) {
  const gen = overlayGen;
  const top = await fetchTop(m.id);
  if (gen !== overlayGen) return;
  const box = $('online-entry');
  if (!top) {
    const ok = await qualifies(m.id, result.score); // offline, this uses the last board seen
    if (gen !== overlayGen) return;
    box.innerHTML = `<p class="lb-note">You're offline, so the leaderboard can't load.</p>${
      ok
        ? `<form id="entry-form" class="initials-form">
             <label for="initials">This score would make the ${m.name} leaderboard! Your initials:</label>
             <div class="initials-row">${initialsInput()}</div>
           </form>`
        : ''
    }<p class="lb-note entry-note" aria-live="polite"></p>${scoresHtml(m, localRank)}`;
    if (ok) wireEntry(m, result);
    return;
  }
  // Equal scores list oldest first, so a new score goes after any it ties with.
  const at = result.score > 0 ? top.filter((t) => t.score >= result.score).length : TOP;
  if (at >= TOP) {
    box.innerHTML = `${boardLabel(m)}${onlineHtml(top)}<p class="lb-note">The top ${TOP} starts at ${(top[TOP - 1].score + 1).toLocaleString()}.</p>`;
    return void flushPending();
  }
  box.innerHTML = `${boardLabel(m)}${onlineHtml(top, -1, { at, score: result })}<p class="lb-note entry-note" aria-live="polite">You made number ${at + 1}! Enter your initials and post.</p>`;
  wireEntry(m, result);
}

/**
 * Hook up the initials box inside #online-entry. Its Post button sits with Home and Play again at the bottom of
 * the card, and takes over as the main button until the score is posted.
 */
function wireEntry(m: GameMode, result: GameResult) {
  const gen = overlayGen;
  const box = $('online-entry');
  const form = box.querySelector('form')!;
  const input = form.querySelector('input')!;
  const note = box.querySelector('.entry-note')!;
  const actions = $('overlay-actions');
  const playAgain = actions.querySelector('.btn-feed');
  playAgain?.classList.replace('btn-feed', 'btn-quiet');
  const button = document.createElement('button');
  button.type = 'submit';
  button.className = 'btn btn-feed';
  button.textContent = 'Post';
  button.setAttribute('form', form.id); // submits the form from outside it
  actions.appendChild(button);
  const done = () => {
    button.remove();
    playAgain?.classList.replace('btn-quiet', 'btn-feed');
  };
  // Post stays disabled until there are exactly three letters.
  const ready = () => (button.disabled = !/^[A-Z]{3}$/.test(input.value));
  input.addEventListener('input', () => {
    input.value = input.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
    ready();
  });
  ready();
  input.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const initials = input.value;
    if (!/^[A-Z]{3}$/.test(initials)) return void (note.textContent = 'Three letters, please.');
    button.disabled = true;
    note.textContent = 'Posting…';
    saveInitials(initials);
    const res = await postScore({ board: m.id, initials, ...result, version: __APP_VERSION__, playedAt: new Date().toISOString() });
    if (gen !== overlayGen) return;
    if (res.status !== 'rejected') done();
    if (res.status === 'posted') {
      const mine = res.top.map((t) => t.initials === initials && t.score === result.score).lastIndexOf(true);
      box.innerHTML = `${boardLabel(m)}${onlineHtml(res.top, mine)}${mine < 0 ? `<p class="lb-note">Posted at number ${res.rank}.</p>` : ''}`;
    } else if (res.status === 'queued') {
      box.innerHTML = `<p class="lb-note">Saved. Your score will post next time you're online.</p>`;
    } else {
      ready();
      note.textContent = res.error === 'blocked-initials' ? 'Try different initials.' : "Sorry, that score couldn't be posted.";
    }
  });
}

function showHelp(back = hideOverlay) {
  const gem = (k: string) => `<span class="gem-key" style="background:var(--gem-${k})"></span>`;
  showOverlay(
    'How to play',
    `<ul>
      <li>Drag across touching letters, or tap them one by one, to spell a word of 3+ letters.</li>
      <li>Tap the last letter again, or press <b>Feed</b> to feed the word to ${goatName()}.</li>
      <li>Longer words and rare letters score more. <b>Qu</b> counts as two letters.</li>
      <li>Long words leave gems that multiply your next word: ${gem('green')}6 ${gem('gold')}7 ${gem('sapphire')}8 ${gem('diamond')}9 ${gem('crystal')}10+ letters.</li>
      <li><b style="color:#c4320f">Burning tiles</b> burn the tile below each turn. Use them in a word to put them out. If one reaches the bottom, the game ends.</li>
      <li>Short words can start new fires, and so can <b>Scramble</b>.</li>
      <li>Spell the bonus word for extra points. Fill the hay bar to reach the next level.</li>
      ${modes.map((m) => (m.help ? `<li>${m.help}</li>` : '')).join('')}
    </ul>${scoresHtml(mode)}`,
    [{ label: 'Got it', primary: true, run: back }],
  );
}

/** The people who made Bookgoat, shown when you tap the version number on the home screen. */
const CREDITS = [
  { name: 'Justin Martin', roles: 'Design, Testing, Tuning' },
  { name: 'Kieran Martin', roles: 'Voice Lines, Testing, Design' },
  { name: 'Liv Martin', roles: 'Testing' },
  { name: 'Angeline Martin', roles: 'Testing, Inspiration' },
  { name: 'Claude', roles: 'Code Support' },
];
function showCredits() {
  const close = () => {
    hideOverlay();
    $('splash-version').focus(); // stay on the home screen
  };
  showOverlay(
    'Credits',
    `<p>Thank you to everyone who helped make Bookgoat!</p>
    <ul class="credits">${CREDITS.map((c) => `<li><b>${c.name}</b><span>${c.roles}</span></li>`).join('')}</ul>`,
    [{ label: 'Close', primary: true, run: close }],
  );
}

function confirmNewGame(back = hideOverlay) {
  if (game.state.wordsPlayed === 0) return newGame();
  showOverlay('Start a new game?', '<p>Your current game will be lost.</p>', [
    { label: back === hideOverlay ? 'Keep playing' : 'Back', run: back },
    { label: 'New game', primary: true, run: newGame },
  ]);
}

/** The game's stats and recent words, for the menu. */
function statsHtml() {
  const s = game.state;
  const stat = (label: string, value: string) => `<div><span class="label">${label}</span><span class="stat">${value}</span></div>`;
  const recent = s.history.length
    ? s.history.map((h) => `<li>${h.word}<span>${h.points}</span></li>`).join('')
    : `<li class="empty">Words you feed ${goatName()} show up here.</li>`;
  return `<div class="menu-stats">${stat('Longest', s.longestWord || '—')}${stat('Best word', s.bestWord ? `${s.bestWord.word} ${s.bestWord.points}` : '—')}${stat('Words', String(s.wordsPlayed))}</div>
    <div class="history-block"><span class="label">Recent words</span><ol class="history">${recent}</ol></div>`;
}

/** The gear menu, like Adventure's: the stats, then How to play, the leaderboard, New game and Home. Blitz pauses while it's open. */
function openMenu() {
  // Not while a word is landing or before Blitz's clock starts (the countdown would run on under the menu).
  if (busy || game.state.gameOver || !mode.canPlay()) return;
  mode.pause?.();
  showMenu();
}
function showMenu() {
  showOverlay(
    'Menu',
    statsHtml(),
    [
      { label: 'How to play', run: () => showHelp(showMenu) },
      ...(leaderboardEnabled ? [{ label: 'Leaderboard', run: () => void showLeaderboard(mode, showMenu) }] : []),
      { label: 'New game', run: () => confirmNewGame(showMenu) },
      { label: 'Go home', run: showHome },
      { label: 'Keep playing', primary: true, run: hideOverlay },
    ],
    true,
  );
}

let toastTimer = 0;
function toast(text: string) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), 2400);
}

/* ---------------- Wire up ---------------- */

$('btn-feed').addEventListener('click', submit);
$('btn-clear').addEventListener('click', clearSelection);
$('btn-scramble').addEventListener('click', confirmScramble);
$('btn-menu').innerHTML = gearIcon.replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->/g, '').trim();
$('btn-menu').addEventListener('click', openMenu);
$('overlay').addEventListener('click', (e) => e.target === $('overlay') && !game.state.gameOver && hideOverlay());
// Refit only when the space really changes (rotation, a resized window), not when browser bars come and go.
window.addEventListener('resize', () => {
  if (window.innerWidth !== fitted.w || stableHeight() !== fitted.h) fitBoard();
});
// iOS Safari ignores user-scalable=no, so block pinch zoom directly.
for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => e.touches.length > 1 && e.preventDefault(), { passive: false });

/* ---------------- Loading screen ---------------- */

new Goat($('splash-goat'));
const welcome = new Audio(welcomeUrl);
let welcomeDone = false;
let afterWelcome: (() => void) | null = null;
function finishWelcome() {
  welcomeDone = true;
  afterWelcome?.();
}
lipSync($('splash-goat'), welcome, welcomeJaw); // her jaw follows the greeting's loudness
welcome.addEventListener('ended', finishWelcome);
welcome.addEventListener('error', finishWelcome);

// Greet as soon as the splash is ready. Most browsers block sound until the first tap or key
// on a page, so if this is refused, greet on that first tap or key instead.
function playWelcome() {
  welcome.play().catch(() => {
    const retry = () => {
      document.removeEventListener('pointerdown', retry, true);
      document.removeEventListener('keydown', retry, true);
      welcome.play().catch(finishWelcome);
    };
    document.addEventListener('pointerdown', retry, true);
    document.addEventListener('keydown', retry, true);
  });
}

// Tap anywhere on the home screen (other than a button) to hear the greeting again.
$('splash').addEventListener('click', (e) => {
  if ((e.target as Element).closest('button') || !welcome.paused) return;
  welcome.currentTime = 0;
  welcome.play().catch(() => {});
});

const homeButtons = () => ['btn-start', 'btn-blitz', 'btn-adventure', 'btn-friends'].map((id) => $<HTMLButtonElement>(id));

// Let Rapunzel finish her greeting before showing the board, then run `then` once the home screen has gone.
// `beforeFade` runs just as the home screen starts to fade, to put the next screen behind it.
function startFromSplash(then?: () => void, beforeFade?: () => void) {
  const splash = $('splash');
  for (const b of homeButtons()) b.disabled = true;
  let left = false;
  const leave = () => {
    if (left) return;
    left = true;
    beforeFade?.();
    splash.classList.add('leaving');
    window.setTimeout(() => {
      splash.hidden = true;
      then?.();
    }, 400);
  };
  if (welcomeDone && welcome.paused) return leave();
  afterWelcome = leave;
  window.setTimeout(leave, 4000); // never get stuck if the audio stalls
}

/** Refresh the home screen's buttons from the Classic save. */
function setupHome() {
  const saved = loadGame();
  const inProgress = !!saved && saved.wordsPlayed > 0 && !saved.gameOver;
  $('btn-start').textContent = inProgress ? 'Continue' : 'Play Classic';
  $('splash-saved').textContent = inProgress ? `Classic game in progress: level ${saved.level}, ${saved.score.toLocaleString()} points` : '';
  $('splash-saved').hidden = !inProgress;
  for (const b of homeButtons()) b.disabled = false;
}

function showHome() {
  mode.stop();
  hideOverlay();
  setupHome();
  const splash = $('splash');
  splash.classList.remove('leaving');
  splash.hidden = false;
  $('btn-start').focus();
}

// Swap in the mode's board before the home screen fades, so the old board never shows.
for (const [button, m] of [['btn-start', classic], ['btn-blitz', blitz]] as const) {
  $(button).addEventListener('click', () => {
    enterMode(m);
    startFromSplash(() => {
      dropTiles();
      mode.begin();
    });
  });
}

$('btn-adventure').hidden = !FEATURES.adventure;
// Loaded only when the feature is on, so a build without it carries none of its code.
if (FEATURES.adventure) {
  void import('./adventure/adventure').then(({ createAdventure }) => {
    const adventure = createAdventure({ home: showHome, tileSelected: playTileSelect, wordFormed: soundWord, gemSpawned: playGemSpawn, boardDropped: playBoardReset });
    $('btn-adventure').addEventListener('click', () => startFromSplash(undefined, () => adventure.open()));
  });
}

$('btn-friends').hidden = !FEATURES.friends;
// Friends is loaded the same way, only when its feature is on.
if (FEATURES.friends) {
  void import('./friends/friends').then(({ createFriends }) => {
    const friends = createFriends({ home: showHome, tileSelected: playTileSelect, wordFormed: soundWord, gemSpawned: playGemSpawn, boardDropped: playBoardReset });
    $('btn-friends').addEventListener('click', () => startFromSplash(undefined, () => friends.open()));
  });
}

// The goat creator is loaded the same way. Tapping the goat on the home screen opens it, and so does a button under the modes.
if (FEATURES.creator) {
  void import('./creator/creator').then(({ createCreator }) => {
    const creator = createCreator({ closed: () => $('btn-start').focus() });
    const goatEl = $('splash-goat');
    goatEl.classList.add('can-customise');
    goatEl.addEventListener('click', (e) => {
      e.stopPropagation(); // don't also replay the greeting
      creator.open();
    });
    $('btn-creator').hidden = false;
    $('btn-creator').addEventListener('click', () => creator.open());
  });
}

for (const [button, m] of [['btn-board-classic', classic], ['btn-board-blitz', blitz]] as const) {
  $(button).innerHTML = leaderboardIcon.replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->/g, '').trim();
  $(button).hidden = !leaderboardEnabled;
  $(button).addEventListener('click', () => void showLeaderboard(m));
}
// Post any scores saved while offline, now and whenever the connection comes back.
void flushPending();
window.addEventListener('online', () => void flushPending());

$('splash-version').textContent = `v${__APP_VERSION__}`;
$('splash-version').addEventListener('click', showCredits); // the only way to the credits
setupHome();
$('btn-start').focus();
playWelcome();

fitBoard();
